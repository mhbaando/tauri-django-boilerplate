"""
Root WebSocket URL routing (Django Channels).

Add app routing modules here as WebSocket consumers are created.
"""

from django.urls import URLPattern

from apps.security.routing import websocket_urlpatterns as security_ws

websocket_urlpatterns: list[URLPattern] = [*security_ws]
