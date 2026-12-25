"""
Development settings.

Reference: https://docs.djangoproject.com/en/5.2/howto/settings/
"""

import os

from .base import *  # noqa: F403

DEBUG = True

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or "django-insecure-dev-only-key"

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS") or ["127.0.0.1", "localhost"]  # noqa: F405

CORS_ALLOWED_ORIGINS = env_list("DJANGO_CORS_ALLOWED_ORIGINS") or [  # noqa: F405
    "http://localhost:1420",
    "http://127.0.0.1:1420",
]
CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS

# Browsable API is convenient during development; prod is JSON-only.
REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ],
}
