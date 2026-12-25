"""
Django 5.2 base settings.

Environment variables are loaded from backend/.env (python-dotenv).
Reference: https://docs.djangoproject.com/en/5.2/ref/settings/
"""

import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

# backend/ (config/settings/base.py -> config/settings -> config -> backend)
BASE_DIR = Path(__file__).resolve().parent.parent.parent

load_dotenv(BASE_DIR / ".env")

LOG_DIR = Path(os.environ.get("DJANGO_LOG_DIR", str(BASE_DIR / "logs")))
LOG_DIR.mkdir(parents=True, exist_ok=True)
LOG_RETENTION_DAYS = int(os.environ.get("LOG_RETENTION_DAYS", "90"))
PERMISSION_CACHE_TTL_SECONDS = int(os.environ.get("PERMISSION_CACHE_TTL_SECONDS", "300"))
API_RESPONSE_CACHE_TTL_SECONDS = int(os.environ.get("API_RESPONSE_CACHE_TTL_SECONDS", "60"))
API_RESPONSE_CACHE_ENABLED = os.environ.get("API_RESPONSE_CACHE_ENABLED", "true").lower() in {
    "1",
    "true",
    "yes",
    "on",
}
WS_AUTH_TIMEOUT_SECONDS = int(os.environ.get("WS_AUTH_TIMEOUT_SECONDS", "10"))


def env_bool(name: str, default: bool = False) -> bool:
    return os.environ.get(name, str(default)).lower() in {"1", "true", "yes", "on"}


def env_list(name: str) -> list[str]:
    return [item.strip() for item in os.environ.get(name, "").split(",") if item.strip()]


# API rate limiting (Redis fixed windows via Django cache). Applied to all /api/
# requests before Blocklist/JWT/DRF so public and private endpoints are covered.
RATE_LIMIT_ENABLED = env_bool("RATE_LIMIT_ENABLED", True)
RATE_LIMIT_POLICIES = {
    "global_ip": os.environ.get("RATE_LIMIT_GLOBAL_IP", "300/min"),
    "global_device": os.environ.get("RATE_LIMIT_GLOBAL_DEVICE", "120/min"),
}


# SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "unsafe-dev-only-key")

# SECURITY WARNING: don't run with debug turned on in production!
DEBUG = env_bool("DJANGO_DEBUG", False)

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS") or ["127.0.0.1", "localhost"]


# Application definition

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "apps.users",
    "apps.auth",
    "apps.security",
    "apps.audit",
    "apps.permissions",
    "common",
    "channels",
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "django_filters",
    # Add domain apps from apps/ here (e.g. "apps.core").
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.audit.middleware.RequestAuditMiddleware",
    "common.rate_limit.middleware.ApiRateLimitMiddleware",
    "apps.security.middleware.BlocklistMiddleware",
    "apps.auth.middleware.JWTAuthenticationMiddleware",
    "common.cache.middleware.ResponseCacheMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"


# Database
# https://docs.djangoproject.com/en/5.2/ref/settings/#databases
# PostgreSQL via psycopg 3.

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("POSTGRES_DB", "tauri_django_boilerplate"),
        "USER": os.environ.get("POSTGRES_USER", "postgres"),
        "PASSWORD": os.environ.get("POSTGRES_PASSWORD", ""),
        "HOST": os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        "PORT": os.environ.get("POSTGRES_PORT", "5432"),
        "CONN_MAX_AGE": 60,
    }
}


# Password validation
# https://docs.djangoproject.com/en/5.2/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.CommonPasswordValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.NumericPasswordValidator",
    },
]


# Internationalization
# https://docs.djangoproject.com/en/5.2/topics/i18n/

LANGUAGE_CODE = "en-us"

TIME_ZONE = "UTC"

USE_I18N = True

USE_TZ = True


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/5.2/howto/static-files/

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Media files (user uploads, e.g. User.photo)
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"


# Default primary key field type
# https://docs.djangoproject.com/en/5.2/ref/settings/#default-auto-field

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Custom user model (apps/users, inherits common.models.BaseModel)
AUTH_USER_MODEL = "users.User"


# Django REST Framework

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "apps.auth.authentication.DeviceBoundJWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "apps.permissions.permissions.DjangoModelPermissionsWithView",
    ],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.MultiPartParser",
        "rest_framework.parsers.FormParser",
    ],
    "EXCEPTION_HANDLER": "apps.audit.handlers.api_exception_handler",
    "DEFAULT_PAGINATION_CLASS": "common.pagination.CustomPageNumberPagination",
    # URL path versioning: /api/v1/..., /api/v2/...
    "DEFAULT_VERSIONING_CLASS": "rest_framework.versioning.URLPathVersioning",
    "DEFAULT_VERSION": "v1",
    "ALLOWED_VERSIONS": ["v1"],
    "VERSION_PARAM": "version",
}

# djangorestframework-simplejwt
# https://django-rest-framework-simplejwt.readthedocs.io/en/latest/settings.html

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
    "ALGORITHM": "HS256",
    "AUTH_HEADER_TYPES": ("Bearer",),
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "user_id",
    "AUTH_TOKEN_CLASSES": ("rest_framework_simplejwt.tokens.AccessToken",),
}


# CORS (django-cors-headers) — Tauri webview + Vite dev origins

CORS_ALLOWED_ORIGINS = env_list("DJANGO_CORS_ALLOWED_ORIGINS")
CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS
CORS_ALLOW_CREDENTIALS = False


# Redis
# https://docs.djangoproject.com/en/5.2/topics/cache/#redis

REDIS_URL = os.environ.get("REDIS_URL", "redis://127.0.0.1:6379/0")

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": REDIS_URL,
        "KEY_PREFIX": "tauri_django",
        "TIMEOUT": 300,
    }
}


# OTP / email / password-reset delivery
# Channels: "email" (default) or "whatsapp" (WhatsApp Cloud API).
# OTP_DELIVERY_CHANNEL remains the default for both flows unless overridden.
OTP_DELIVERY_CHANNEL = os.environ.get("OTP_DELIVERY_CHANNEL", "email")
PASSWORD_RESET_DELIVERY_CHANNEL = os.environ.get(
    "PASSWORD_RESET_DELIVERY_CHANNEL", OTP_DELIVERY_CHANNEL
)
WHATSAPP_API_URL = os.environ.get("WHATSAPP_API_URL", "https://graph.facebook.com/v22.0")
WHATSAPP_PHONE_NUMBER_ID = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "")
WHATSAPP_ACCESS_TOKEN = os.environ.get("WHATSAPP_ACCESS_TOKEN", "")
OTP_EXPIRY_MINUTES = int(os.environ.get("OTP_EXPIRY_MINUTES", "5"))
OTP_MAX_ATTEMPTS = int(os.environ.get("OTP_MAX_ATTEMPTS", "2"))
# Cooldown: level 1 = initial, level 2 = second, then second * factor^(level-2), capped.
OTP_COOLDOWN_INITIAL_MINUTES = int(os.environ.get("OTP_COOLDOWN_INITIAL_MINUTES", "1"))
OTP_COOLDOWN_SECOND_MINUTES = int(os.environ.get("OTP_COOLDOWN_SECOND_MINUTES", "5"))
OTP_COOLDOWN_FACTOR = int(os.environ.get("OTP_COOLDOWN_FACTOR", "3"))
OTP_COOLDOWN_MAX_MINUTES = int(os.environ.get("OTP_COOLDOWN_MAX_MINUTES", "300"))
PASSWORD_RESET_TOKEN_TTL_MINUTES = int(os.environ.get("PASSWORD_RESET_TOKEN_TTL_MINUTES", "10"))

EMAIL_BACKEND = os.environ.get(
    "DJANGO_EMAIL_BACKEND",
    "django.core.mail.backends.console.EmailBackend",
)
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "no-reply@localhost")
EMAIL_HOST = os.environ.get("EMAIL_HOST", "")
EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = env_bool("EMAIL_USE_TLS", True)

# Automatic blocking / blocklist
UNKNOWN_USER_MAX_ATTEMPTS = int(os.environ.get("UNKNOWN_USER_MAX_ATTEMPTS", "3"))
WRONG_PASSWORD_MAX_ATTEMPTS = int(os.environ.get("WRONG_PASSWORD_MAX_ATTEMPTS", "5"))
LOGIN_FAILURE_WINDOW_MINUTES = int(os.environ.get("LOGIN_FAILURE_WINDOW_MINUTES", "15"))
# 0 = permanent until manually unblocked
AUTO_BLOCK_TTL_MINUTES = int(os.environ.get("AUTO_BLOCK_TTL_MINUTES", "0"))
BLOCKLIST_CACHE_TTL_SECONDS = int(os.environ.get("BLOCKLIST_CACHE_TTL_SECONDS", "30"))


# Django Channels (Redis-backed channel layer)
# https://channels.readthedocs.io/en/latest/topics/channel_layers.html

# channels_redis uses blocking BZPOPMIN receive timeouts. redis-py is pinned to
# 7.x (<8) in pyproject.toml to avoid redis-py 8 socket-timeout races that raised
# TimeoutError during normal empty polls; socket_timeout stays above brpop_timeout
# (custom BoilerplateRedisChannelLayer sets brpop_timeout=2s).
REDIS_CHANNEL_SOCKET_TIMEOUT_SECONDS = int(
    os.environ.get("REDIS_CHANNEL_SOCKET_TIMEOUT_SECONDS", "15")
)
CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "common.channels.BoilerplateRedisChannelLayer",
        "CONFIG": {
            "hosts": [
                {
                    "address": REDIS_URL,
                    "socket_timeout": REDIS_CHANNEL_SOCKET_TIMEOUT_SECONDS,
                    "socket_connect_timeout": 5,
                    "retry_on_timeout": True,
                }
            ],
        },
    }
}

# Logging: daily rotating files retained for LOG_RETENTION_DAYS (90) + DB logs pruned by rotate_logs
DJANGO_LOG_LEVEL = os.environ.get("DJANGO_LOG_LEVEL", "INFO")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "verbose": {
            "format": "{asctime} {levelname} {name} {process:d} {thread:d} {message}",
            "style": "{",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "verbose",
        },
        "file": {
            "class": "logging.handlers.TimedRotatingFileHandler",
            "filename": str(LOG_DIR / "app.log"),
            "when": "midnight",
            "backupCount": LOG_RETENTION_DAYS,
            "encoding": "utf-8",
            "utc": True,
            "formatter": "verbose",
        },
    },
    "root": {"handlers": ["console", "file"], "level": DJANGO_LOG_LEVEL},
    "loggers": {
        "django": {
            "handlers": ["console", "file"],
            "level": DJANGO_LOG_LEVEL,
            "propagate": False,
        },
    },
}
