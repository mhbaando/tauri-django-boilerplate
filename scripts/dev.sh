#!/usr/bin/env bash
# Run the Django API and Tauri desktop shell together with prefixed, combined logs.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -t 1 ]]; then
  DJANGO_COLOR=$'\033[32m'
  TAURI_COLOR=$'\033[33m'
  RESET=$'\033[0m'
else
  DJANGO_COLOR=""
  TAURI_COLOR=""
  RESET=""
fi

DJANGO_PID=""
TAURI_PID=""

stop_tree() {
  local pid="$1"
  [[ -z "$pid" ]] && return 0

  local children
  children="$(pgrep -P "$pid" 2>/dev/null || true)"
  for child in $children; do
    stop_tree "$child"
  done

  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
  fi
}

cleanup() {
  local status=$?
  trap - EXIT INT TERM

  stop_tree "$TAURI_PID"
  stop_tree "$DJANGO_PID"

  wait 2>/dev/null || true
  exit "$status"
}
trap cleanup EXIT INT TERM

(
  cd "$ROOT_DIR/backend"
  exec env PYTHONUNBUFFERED=1 uv run uvicorn config.asgi:application \
    --env-file .env \
    --reload \
    --host 127.0.0.1 \
    --port 8000
) > >(awk -v color="$DJANGO_COLOR" -v reset="$RESET" '{
  printf "%s[django]%s %s\n", color, reset, $0
  fflush()
}') 2>&1 &
DJANGO_PID=$!

# Give Django a brief head start so the first splash session check does not race
# the dev server startup (wait for the TCP listener, no HTTP request/log noise).
for _ in $(seq 1 40); do
  if nc -z 127.0.0.1 8000 2>/dev/null; then
    break
  fi
  sleep 0.25
done

(
  cd "$ROOT_DIR"
  exec bun run tauri dev
) > >(awk -v color="$TAURI_COLOR" -v reset="$RESET" '{
  printf "%s[tauri]%s %s\n", color, reset, $0
  fflush()
}') 2>&1 &
TAURI_PID=$!

# Keep running while both are alive; if either exits, clean up the other.
while kill -0 "$DJANGO_PID" 2>/dev/null && kill -0 "$TAURI_PID" 2>/dev/null; do
  sleep 1
done

STATUS=0
if ! kill -0 "$DJANGO_PID" 2>/dev/null; then
  wait "$DJANGO_PID" || STATUS=$?
fi
if ! kill -0 "$TAURI_PID" 2>/dev/null; then
  wait "$TAURI_PID" || STATUS=$?
fi
exit "$STATUS"
