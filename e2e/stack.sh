#!/usr/bin/env bash
# Start, seed, stop or tail the end-to-end test stack (docker-compose.e2e.yml).
#   bash e2e/stack.sh up     build, start, wait for the backend, migrate, seed
#   bash e2e/stack.sh seed   migrate and seed again
#   bash e2e/stack.sh down   stop and delete the stack's containers and volumes (never the dev stack's)
#   bash e2e/stack.sh logs   print every service's logs
set -euo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1  # Git Bash on Windows would rewrite /scripts paths
compose() { docker compose -p devcoach-e2e -f docker-compose.e2e.yml "$@"; }
HEALTH_URL="http://localhost:8001/health"

seed() {
  compose exec -T backend alembic upgrade head
  compose exec -T backend python /scripts/seed_questions.py
}

case "${1:-}" in
  up)
    compose up -d --build
    echo "waiting for $HEALTH_URL"
    for _ in $(seq 1 60); do
      if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then break; fi
      sleep 2
    done
    curl -fsS "$HEALTH_URL" >/dev/null || { echo "backend did not become healthy in 120 s"; compose logs backend; exit 1; }
    seed
    for _ in $(seq 1 30); do
      if curl -fsS http://localhost:5174 >/dev/null 2>&1; then echo "e2e stack ready: http://localhost:5174"; exit 0; fi
      sleep 2
    done
    echo "frontend did not answer on 5174"; compose logs frontend; exit 1
    ;;
  seed) seed ;;
  down) compose down -v --remove-orphans ;;
  logs) compose logs --no-color ;;
  *) echo "usage: $0 up|seed|down|logs" >&2; exit 2 ;;
esac
