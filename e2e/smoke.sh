#!/usr/bin/env bash
# Smoke check of the e2e stack's API against the fake Gemini: start, answer by text, grade an essay.
# Usage: bash e2e/smoke.sh [API_URL]   (default http://localhost:8001/api/v1)
set -euo pipefail
API="${1:-${E2E_API_URL:-http://localhost:8001/api/v1}}"
PY=python3
"$PY" -c "" 2>/dev/null || PY=python

"$PY" - "$API" <<'PY'
import json
import sys
import urllib.error
import urllib.request

api = sys.argv[1]


def post(path, body, expect):
    request = urllib.request.Request(
        f"{api}{path}", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"}, method="POST"
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            status, data = response.status, json.loads(response.read() or b"null")
    except urllib.error.HTTPError as err:
        status, data = err.code, err.read().decode(errors="replace")
    if status != expect:
        sys.exit(f"FAIL {path}: expected {expect}, got {status}: {data}")
    return data


started = post("/interviews/start", {"question_count": 4}, 201)
session = started["session_id"]
answered = post(f"/interviews/{session}/answer", {"answer": "An index lets the database find rows quickly."}, 200)
if (answered.get("next_question") or {}).get("index") != 2:
    sys.exit(f"FAIL answer: expected next_question.index == 2, got {answered.get('next_question')}")

essay = (
    "Yesterday I fix the login bug. Today I write tests for the login flow and review a pull request from my "
    "teammate about caching. The blocker is that the staging database is slow, so the integration tests take a "
    "long time to run and I need help from the platform team to make it faster this week."
)
graded = post("/english/writing/evaluate", {"task_type": "TECH_STANDUP", "prompt_topic": "Daily standup", "user_essay": essay}, 201)
corrections = graded.get("sentence_corrections") or (graded.get("evaluation") or {}).get("sentence_corrections") or []
if len(corrections) != 1:
    sys.exit(f"FAIL writing: expected 1 correction, got {len(corrections)}")
print(f"smoke ok: session {session}, writing correction {corrections[0]['original_sentence']!r}")
PY
