"""The fake Gemini, driven through the app's real google-genai client and gateway, so the requests it sees are
exactly what the SDK sends in the end-to-end stack."""

import socket
import threading
import time

import httpx
import pytest
import uvicorn

from app.core.ai_errors import AiBusy
from app.core.config import Settings
from app.schemas.english import SpeakingEvaluation, SubmissionType
from app.schemas.interview import InterviewEvaluation, ReportSynthesis, VoiceEvaluation
from app.services.english_coach import Audio, EnglishCoach, GeminiLlm
from app.services.gemini_gateway import QuotaMemory, build_gateway
from app.services.speaking_coach import SpeakingCoach

FIXED_TRANSCRIPT = "An index lets the database find rows without scanning the whole table."
ESSAY = "Yesterday I fix the login bug. Today I write tests for it and more, then I review a pull request."


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="module")
def base_url():
    from server import app

    port = _free_port()
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    for _ in range(100):
        if server.started:
            break
        time.sleep(0.05)
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    thread.join(timeout=5)


@pytest.fixture
def gateway(base_url):
    gw = build_gateway(Settings(database_url="sqlite://", gemini_api_key="k", gemini_base_url=base_url))
    gw.sleep = lambda _: None  # the busy test would otherwise wait out real retry delays
    gw.quota_memory = QuotaMemory()
    return gw


def test_writing_reply_passes_the_coach(gateway):
    evaluation = EnglishCoach(GeminiLlm(gateway, "m", operation="writing_eval")).evaluate(
        ESSAY, SubmissionType.TECH_STANDUP
    )

    assert evaluation.overall_band == 6.5
    assert [c.original_sentence for c in evaluation.sentence_corrections] == ["Yesterday I fix the login bug."]
    assert evaluation.sentence_corrections[0].corrected_sentence == "Corrected: Yesterday I fix the login bug."


def test_interview_text_reply_asks_no_followup(gateway):
    raw = GeminiLlm(gateway, "m", operation="interview_eval", schema=InterviewEvaluation)("S", "U")

    evaluation = InterviewEvaluation.model_validate_json(raw)
    assert evaluation.should_ask_followup is False
    assert evaluation.is_on_topic is True
    assert evaluation.next_ai_question == ""


def test_voice_reply_has_the_fixed_transcript(gateway):
    llm = GeminiLlm(gateway, "m", operation="interview_voice_eval", schema=VoiceEvaluation)

    evaluation = VoiceEvaluation.model_validate_json(llm("S", "U", Audio(b"x", "audio/webm")))

    assert evaluation.transcript == FIXED_TRANSCRIPT
    assert evaluation.should_ask_followup is False


def test_report_has_one_entry_per_question(gateway):
    prompt = "Target role: R\n\nQuestion 1 (SQL, MID): What is an index?\n\nQuestion 2 (SQL, MID): What is a join?"

    raw = GeminiLlm(gateway, "m", operation="report", schema=ReportSynthesis)("S", prompt)

    assert [q.question_number for q in ReportSynthesis.model_validate_json(raw).questions] == [1, 2]


def test_embeddings_are_768_and_stable(gateway):
    from google.genai import types

    config = types.EmbedContentConfig(task_type="RETRIEVAL_QUERY", output_dimensionality=768)
    first = gateway.embed(operation="embed_query", model="m", contents=["a", "b"], config=config)
    again = gateway.embed(operation="embed_query", model="m", contents=["a"], config=config)

    assert [len(e.values) for e in first.embeddings] == [768, 768]
    assert first.embeddings[0].values == again.embeddings[0].values
    assert first.embeddings[0].values != first.embeddings[1].values


def test_busy_marker_is_ai_busy(gateway):
    coach = EnglishCoach(GeminiLlm(gateway, "m", operation="writing_eval"))

    with pytest.raises(AiBusy) as exc:
        coach.evaluate(ESSAY + " E2E_FAIL_BUSY", SubmissionType.TECH_STANDUP)

    assert exc.value.retry_after == 3


def test_unknown_schema_is_a_400(base_url):
    body = {
        "contents": [{"role": "user", "parts": [{"text": "hi"}]}],
        "generationConfig": {"responseSchema": {"type": "OBJECT", "properties": {"foo": {"type": "STRING"}}}},
    }

    response = httpx.post(f"{base_url}/v1beta/models/m:generateContent", json=body)

    assert response.status_code == 400
    assert "foo" in response.json()["error"]["message"]


def test_speaking_reply_passes_the_coach(gateway):
    llm = GeminiLlm(gateway, "m", operation="speaking_eval", schema=SpeakingEvaluation)

    graded = SpeakingCoach(llm).evaluate(Audio(b"x", "audio/webm"), "Describe a bug you fixed.")

    assert graded.evaluation.transcript == FIXED_TRANSCRIPT
    assert graded.overall_band == 6.5
    assert [u.used for u in graded.evaluation.vocabulary_upgrades] == ["find"]
