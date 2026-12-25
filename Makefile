.PHONY: run

run:
	cd backend && uv run uvicorn config.asgi:application --env-file .env --reload --host 127.0.0.1 --port 8000
