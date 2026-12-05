# End-to-end tests

The specs drive the real frontend and backend in Chromium. Gemini is replaced by a local fake (`fake_gemini/`), so the
tests use no API key and no quota.

The test stack (`docker-compose.e2e.yml`) is separate from the dev stack. It has its own containers (`devcoach_e2e_*`),
ports (frontend 5174, backend 8001) and volumes, and it needs no `.env`. Both stacks can run at the same time.

```bash
bash e2e/stack.sh up     # build, start, migrate, seed the 80 questions
bash e2e/smoke.sh        # quick API check: start an interview, answer it, grade an essay
bash e2e/stack.sh logs   # every service's logs
bash e2e/stack.sh down   # stop and delete the test stack's containers and volumes
```

The fake's own tests (they call it through the app's real Gemini client):

```bash
MSYS_NO_PATHCONV=1 docker compose run --rm -T --no-deps -v "$(pwd -W)/e2e/fake_gemini:/fake:ro" backend \
  sh -c "pip install -q -r requirements-dev.txt; cd /fake && python -m pytest -q -p no:cacheprovider"
```

On Linux or macOS use `$(pwd)` instead of `$(pwd -W)` and drop `MSYS_NO_PATHCONV=1`.
