import re
from collections.abc import Callable
from dataclasses import dataclass

from google.genai import types
from pydantic import BaseModel, ValidationError

from app.core.config import Settings
from app.core.errors import AppError
from app.schemas.english import SubmissionType, WritingEvaluation
from app.services import english_prompts
from app.services.gemini_gateway import build_gateway

MAX_RETRIES = 2
# Low for stable bands. Not 0: Gemini can loop on long structured output with greedy decoding.
TEMPERATURE = 0.1

# (system_prompt, user_prompt) -> raw JSON text from the model. A model that can hear also takes an
# optional third argument, the recording; text-only callers never pass it.
Llm = Callable[..., str]


@dataclass(frozen=True)
class Audio:
    """A recording sent to the model with the prompt."""

    data: bytes
    mime_type: str


class _InvalidEvaluation(Exception):
    pass


def _squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


class GeminiLlm:
    """Asks Gemini for JSON matching `schema`, through the gateway (timeouts, retries, error classes, limits).

    `operation` names the call in the logs: writing_eval, speaking_eval, interview_eval, interview_voice_eval, report.
    """

    def __init__(
        self,
        gateway,
        model: str,
        *,
        operation: str,
        temperature: float = TEMPERATURE,
        schema: type[BaseModel] = WritingEvaluation,
    ):
        self.gateway = gateway
        self.model = model
        self.operation = operation
        self.temperature = temperature
        self.schema = schema

    def __call__(self, system_prompt: str, user_prompt: str, audio: Audio | None = None) -> str:
        contents = user_prompt
        if audio is not None:
            contents = [types.Part.from_bytes(data=audio.data, mime_type=audio.mime_type), user_prompt]
        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=self.temperature,
            response_mime_type="application/json",
            response_schema=self.schema,
        )
        response = self.gateway.generate(
            operation=self.operation, model=self.model, contents=contents, config=config, has_audio=audio is not None
        )
        # A blocked or empty reply has no text; return "" so the coach treats it as invalid.
        return response.text or ""


class EnglishCoach:
    def __init__(self, llm: Llm, max_retries: int = MAX_RETRIES):
        self.llm = llm
        self.max_retries = max_retries

    def evaluate(self, text: str, submission_type: SubmissionType) -> WritingEvaluation:
        if not text.strip():
            raise AppError(422, "EMPTY_SUBMISSION", "Submission text must not be empty")

        system = english_prompts.system_prompt(submission_type)
        prompt = english_prompts.user_prompt(text)
        for _ in range(self.max_retries + 1):
            # AI failures (busy, quota, timeout...) are AiErrors from the gateway and go straight to the client.
            raw = self.llm(system, prompt)
            try:
                return self._parse(raw, text)
            except _InvalidEvaluation as exc:
                prompt = english_prompts.retry_prompt(text, str(exc))

        raise AppError(502, "AI_INVALID_RESPONSE", "The AI service returned an unusable evaluation")

    @staticmethod
    def _parse(raw: str, text: str) -> WritingEvaluation:
        try:
            evaluation = WritingEvaluation.model_validate_json(raw)
        except ValidationError as exc:
            problems = "; ".join(
                f"{'.'.join(str(p) for p in err['loc']) or 'response'}: {err['msg']}" for err in exc.errors()
            )
            raise _InvalidEvaluation(problems) from exc

        haystack = _squash(text)
        for correction in evaluation.sentence_corrections:
            if _squash(correction.original_sentence) not in haystack:
                raise _InvalidEvaluation(
                    f"original_sentence is not quoted verbatim from the submission: {correction.original_sentence!r}"
                )
        return evaluation


def build_english_coach(settings: Settings) -> EnglishCoach:
    return EnglishCoach(GeminiLlm(build_gateway(settings), settings.gemini_model, operation="writing_eval"))
