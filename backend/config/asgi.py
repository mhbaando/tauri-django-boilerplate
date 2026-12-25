"""
ASGI config for the config project.

Served with uvicorn (HTTP + WebSockets) and Django Channels.
Reference: https://channels.readthedocs.io/en/latest/installation.html
"""

import os

from channels.auth import AuthMiddlewareStack
from channels.routing import ProtocolTypeRouter, URLRouter
from channels.security.websocket import AllowedHostsOriginValidator
from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.prod")

# Initialize Django's ASGI application early to ensure the app registry is
# populated before importing routing/consumers that may import models.
django_asgi_app = get_asgi_application()

from config.routing import websocket_urlpatterns  # noqa: E402

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        # WebSocket origins are validated against ALLOWED_HOSTS.
        # Tauri packaged origins: tauri://localhost (macOS/Linux, hostname localhost),
        # http://tauri.localhost (Windows -> add tauri.localhost to ALLOWED_HOSTS or
        # replace this validator with one that checks Tauri origins explicitly).
        "websocket": AllowedHostsOriginValidator(
            AuthMiddlewareStack(URLRouter(websocket_urlpatterns))
        ),
    }
)
