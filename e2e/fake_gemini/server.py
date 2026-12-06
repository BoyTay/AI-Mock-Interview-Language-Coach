"""A fake Gemini API for the end-to-end test stack. It never calls the network.

It answers the two URLs the google-genai SDK uses, `models/{model}:generateContent` and
`models/{model}:batchEmbedContents`, with fixed replies that pass the app's own checks:

- the reply is picked by the property names of the requested response schema;
- an unknown schema gets a 400 naming its keys, so a new schema fails loudly instead of quietly;
- `E2E_FAIL_BUSY` anywhere in the user text gets a per-minute 429 with a 3 s RetryInfo.

Run: uvicorn server:app --app-dir /fake --host 0.0.0.0 --port 8090
"""

import hashlib
import json
import math
import re
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

EMBEDDING_DIM = 768
BUSY_MARKER = "E2E_FAIL_BUSY"
FIXED_TRANSCRIPT = "An index lets the database find rows without scanning the whole table."

app = FastAPI(title="fake-gemini")


def _error(status: int, status_name: str, message: str, details: list | None = None) -> JSONResponse:
    error = {"code": status, "status": status_name, "message": message}
    if details:
        error["details"] = details
    return JSONResponse({"error": error}, status_code=status)


def _user_text(body: dict) -> str:
    return "\n".join(
        part.get("text", "") for content in body.get("contents", []) for part in content.get("parts", [])
    )


def _schema_keys(body: dict) -> set[str]:
    config = body.get("generationConfig", {})
    schema = config.get("responseSchema") or config.get("responseJsonSchema") or {}
    return set(schema.get("properties", {}))


def _first_sentence(text: str) -> str:
    essay = text.split("<submission>\n", 1)[-1].split("\n</submission>", 1)[0].strip()
    match = re.match(r"(.+?[.!?])(\s|$)", essay, re.S)
    return (match.group(1) if match else essay).strip()


def _writing(text: str) -> dict:
    first = _first_sentence(text)
    criterion = {"score": 6.5, "feedback": "Fake feedback for end-to-end tests."}
    return {
        "overall_band": 6.5,
        "criteria": {
            "task_response": criterion,
            "coherence_cohesion": criterion,
            "lexical_resource": criterion,
            "grammatical_range": criterion,
        },
        "sentence_corrections": [
            {
                "original_sentence": first,
                "corrected_sentence": f"Corrected: {first}",
                "error_category": "Grammar",
                "explanation": "Fake correction for end-to-end tests.",
            }
        ],
        "upgraded_vocabulary": [
            {
                "basic_word": "fix",
                "advanced_alternative": "resolve",
                "c2_alternative": "rectify",
                "context_example": "I resolved the login bug.",
            }
        ],
    }


def _interview() -> dict:
    return {
        "technical_accuracy_score": 80,
        "communication_clarity_score": 75,
        "star_method_compliance": None,
        "is_on_topic": True,
        "critique": "Fake critique for end-to-end tests.",
        "optimal_reference_answer": "An index is a data structure that lets the database find rows quickly.",
        "should_ask_followup": False,
        "next_ai_question": "",
        "extracted_mistake_card": {
            "should_create": True,
            # Unique per reply: the app keeps one card per front/back, and a rerun of the specs needs a new, due card.
            "front": f"What does a database index do? ({uuid.uuid4().hex[:6]})",
            "back": "It lets the database find rows without scanning the whole table.",
        },
    }


def _voice() -> dict:
    return {
        **_interview(),
        "transcript": FIXED_TRANSCRIPT,
        "fluency_score": 70,
        "pronunciation_notes": "",
        "filler_words": [],
    }


def _speaking() -> dict:
    criterion = {"score": 6.5, "feedback": "Fake feedback for end-to-end tests."}
    return {
        "transcript": FIXED_TRANSCRIPT,
        "summary": "Fake speaking summary for end-to-end tests.",
        "criteria": {"fluency": criterion, "pronunciation": criterion, "vocabulary": criterion, "grammar": criterion},
        "marks": [],
        "grammar_corrections": [],
        # "find" is in FIXED_TRANSCRIPT, so the upgrade points at a word the speaker really used.
        "vocabulary_upgrades": [{"used": "find", "better": "locate", "explanation": "A more precise verb."}],
    }


def _report(text: str) -> dict:
    numbers = sorted({int(n) for n in re.findall(r"Question (\d+) \(", text)})
    return {
        "headline": "Fake report for end-to-end tests",
        "summary": "The candidate answered the questions clearly.",
        "strengths": [{"title": "Clear answers", "text": "Answers were short and to the point."}],
        "gaps": [{"title": "Depth", "level": "Medium", "text": "Add more detail on trade-offs."}],
        "star": None,
        "questions": [
            {
                "question_number": n,
                "tags": [{"text": "Clear", "tone": "good"}],
                "answer_highlights": [],
                "reference_highlights": [],
            }
            for n in numbers
        ],
    }


def _reply_for(keys: set[str], text: str) -> dict | None:
    if "overall_band" in keys:
        return _writing(text)
    if "marks" in keys:
        return _speaking()
    if {"transcript", "technical_accuracy_score"} <= keys:
        return _voice()
    if "technical_accuracy_score" in keys:
        return _interview()
    if "headline" in keys:
        return _report(text)
    return None


def _vector(text: str) -> list[float]:
    """A stable unit vector derived from the text, so retrieval is deterministic."""
    values: list[float] = []
    counter = 0
    while len(values) < EMBEDDING_DIM:
        digest = hashlib.sha256(f"{counter}:{text}".encode()).digest()
        values.extend(b / 127.5 - 1.0 for b in digest)
        counter += 1
    values = values[:EMBEDDING_DIM]
    norm = math.sqrt(sum(v * v for v in values)) or 1.0
    return [v / norm for v in values]


@app.post("/{version}/models/{target}")
async def model_call(version: str, target: str, request: Request):
    body = await request.json()
    _, _, method = target.partition(":")
    if method == "batchEmbedContents":
        texts = [
            " ".join(p.get("text", "") for p in item.get("content", {}).get("parts", []))
            for item in body.get("requests", [])
        ]
        return {"embeddings": [{"values": _vector(t)} for t in texts]}
    if method == "embedContent":
        text = " ".join(p.get("text", "") for p in body.get("content", {}).get("parts", []))
        return {"embedding": {"values": _vector(text)}}
    if method != "generateContent":
        return _error(404, "NOT_FOUND", f"fake-gemini: unsupported method {method!r}")

    text = _user_text(body)
    if BUSY_MARKER in text:
        retry = {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "3s"}
        return _error(429, "RESOURCE_EXHAUSTED", "fake busy", [retry])
    keys = _schema_keys(body)
    reply = _reply_for(keys, text)
    if reply is None:
        return _error(400, "INVALID_ARGUMENT", f"fake-gemini: unknown schema {sorted(keys)}")
    return {
        "candidates": [
            {"content": {"role": "model", "parts": [{"text": json.dumps(reply)}]}, "finishReason": "STOP"}
        ]
    }


@app.get("/health")
def health():
    return {"status": "ok"}
