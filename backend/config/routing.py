"""
Root WebSocket URL routing (Django Channels).

Add app routing modules here as WebSocket consumers are created, for example:

    from apps.chat.routing import websocket_urlpatterns as chat_ws

    websocket_urlpatterns = [*chat_ws]
"""

from django.urls import URLPattern

websocket_urlpatterns: list[URLPattern] = []
