.PHONY: run dev collectstatic

run:
	cd backend && uv run uvicorn config.asgi:application --env-file .env --reload --host 127.0.0.1 --port 8000

dev:
	./scripts/dev.sh

collectstatic:
	cd backend && uv run python manage.py collectstatic --noinput
