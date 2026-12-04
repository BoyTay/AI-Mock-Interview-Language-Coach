"""How the API answers when the AI fails: status, error body, Retry-After, CORS, and the request deadline."""

import pytest
from sqlalchemy import select

from app.api.routes_english import get_coach
from app.api.routes_interview import get_rag_service
from app.core.ai_errors import AiBusy, AiQuotaExhausted, AiTimeout, AiUnavailable
from app.main import app
from app.models import WritingSubmission
from app.services.gemini_gateway import remaining_seconds
from tests.test_english_coach import ESSAY

WRITING_URL = "/api/v1/english/writing/evaluate"
BODY = {"task_type": "IELTS_TASK2", "prompt_topic": "AI in software testing", "user_essay": ESSAY}


class FailingCoach:
    def __init__(self, error):
        self.error = error

    def evaluate(self, text, submission_type):
        raise self.error


def use_coach(coach):
    app.dependency_overrides[get_coach] = lambda: coach


def test_ai_busy_body_and_header(client, db_session):
    use_coach(FailingCoach(AiBusy(37)))

    response = client.post(WRITING_URL, json=BODY)

    assert response.status_code == 429
    error = response.json()["error"]
    assert error["code"] == "AI_BUSY" and isinstance(error["message"], str)
    assert error["retry_after_seconds"] == 37
    assert response.headers["Retry-After"] == "37"
    assert db_session.scalars(select(WritingSubmission)).all() == []


def test_quota_exhausted_body(client):
    use_coach(FailingCoach(AiQuotaExhausted(61200)))

    response = client.post(WRITING_URL, json=BODY)

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "AI_QUOTA_EXHAUSTED"
    assert response.json()["error"]["retry_after_seconds"] == 61200


def test_unavailable_has_no_retry_after(client):
    use_coach(FailingCoach(AiUnavailable()))

    response = client.post(WRITING_URL, json=BODY)

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "AI_UNAVAILABLE"
    assert "Retry-After" not in response.headers
    assert "retry_after_seconds" not in response.json()["error"]


def test_timeout_is_504(client):
    use_coach(FailingCoach(AiTimeout()))

    response = client.post(WRITING_URL, json=BODY)

    assert response.status_code == 504
    assert response.json()["error"]["code"] == "AI_TIMEOUT"


def test_cors_exposes_retry_after(client):
    response = client.get("/health", headers={"Origin": "http://localhost:5173"})

    assert "retry-after" in response.headers["access-control-expose-headers"].lower()


class BusyRag:
    def retrieve(self, session, **kwargs):
        raise AiBusy(12)


def test_interview_start_embedding_busy_is_429_not_500(client):
    app.dependency_overrides[get_rag_service] = lambda: BusyRag()

    response = client.post("/api/v1/interviews/start", json={})

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "AI_BUSY"


class DeadlineProbeCoach:
    def __init__(self):
        self.seen = None

    def evaluate(self, text, submission_type):
        self.seen = remaining_seconds()
        raise AiTimeout()


def test_route_sets_deadline(client):
    coach = DeadlineProbeCoach()
    use_coach(coach)

    client.post(WRITING_URL, json=BODY)

    assert coach.seen is not None and 50 < coach.seen <= 55


def test_connection_reset_during_grading_is_504_not_500(client, db_session):
    import httpx

    from app.api.routes_english import get_coach
    from app.main import app
    from app.services.english_coach import EnglishCoach, GeminiLlm
    from app.services.gemini_gateway import GeminiGateway, QuotaMemory
    from tests.gateway_helpers import FakeClient

    gateway = GeminiGateway(FakeClient([httpx.ReadError("Connection reset by peer")]), sleep=lambda _: None,
                            quota_memory=QuotaMemory())
    app.dependency_overrides[get_coach] = lambda: EnglishCoach(GeminiLlm(gateway, "m", operation="writing_eval"))
    essay = " ".join(["word"] * 60)

    response = client.post("/api/v1/english/writing/evaluate",
                           json={"task_type": "TECH_STANDUP", "prompt_topic": "t", "user_essay": essay})

    assert response.status_code == 504
    assert response.json()["error"]["code"] == "AI_TIMEOUT"
