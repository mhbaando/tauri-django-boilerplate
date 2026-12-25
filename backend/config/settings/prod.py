"""
Production settings (used by the packaged Tauri sidecar and wsgi/asgi).

Reference: https://docs.djangoproject.com/en/5.2/howto/deployment/checklist/
"""

import os

from .base import *  # noqa: F403

DEBUG = False

# Fail fast if the secret is missing in production.
SECRET_KEY = os.environ["DJANGO_SECRET_KEY"]

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS") or ["127.0.0.1", "localhost"]  # noqa: F405

CORS_ALLOWED_ORIGINS = env_list("DJANGO_CORS_ALLOWED_ORIGINS") or [  # noqa: F405
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
]
CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS

STATIC_ROOT = BASE_DIR / "staticfiles"  # noqa: F405

# JSON-only API in packaged builds.
REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
}
