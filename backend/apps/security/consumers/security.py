import asyncio
import logging

from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.conf import settings

from apps.auth.services.tokens import authenticate_access_token
from apps.permissions.services.realtime import permissions_group
from apps.security.services.blocklist import is_ip_blocked
from apps.security.services.realtime import device_group, ip_group, user_group
from common.exceptions import AccessDeniedError, AuthenticationError

logger = logging.getLogger(__name__)


def _client_ip_from_scope(scope) -> str | None:
    client = scope.get("client")
    if client and client[0]:
        return client[0]
    return None


class SecurityConsumer(AsyncJsonWebsocketConsumer):
    """Authenticated live security channel; server pushes block events and closes."""

    async def connect(self):
        self.authenticated = False
        self.groups_joined: list[str] = []
        await self.accept()
        timeout = getattr(settings, "WS_AUTH_TIMEOUT_SECONDS", 10)
        self._auth_timeout = asyncio.create_task(self._close_if_unauthenticated(timeout))

    async def _close_if_unauthenticated(self, timeout: float) -> None:
        try:
            await asyncio.sleep(timeout)
        except asyncio.CancelledError:
            return
        if not self.authenticated:
            await self.close(code=4401)

    async def disconnect(self, code):
        task = getattr(self, "_auth_timeout", None)
        if task and not task.done():
            task.cancel()
        for group in getattr(self, "groups_joined", []):
            try:
                await self.channel_layer.group_discard(group, self.channel_name)
            except Exception:
                logger.exception("Failed to discard WS group %s", group)

    async def receive_json(self, content, **kwargs):
        if not self.authenticated:
            await self._handle_authenticate(content)
            return
        if content.get("type") == "ping":
            await self.send_json({"type": "pong"})
            return
        await self.send_json({"type": "security.error", "message": "Unknown message type."})

    async def _handle_authenticate(self, content):
        token = content.get("token")
        device_identifier = content.get("device_id")
        if not token or not device_identifier:
            await self._reject("Authentication failed.", code=4401)
            return

        try:
            user, device, _access = await sync_to_async(authenticate_access_token)(
                token=token,
                device_identifier=str(device_identifier),
            )
            client_ip = _client_ip_from_scope(self.scope)
            if client_ip and await sync_to_async(is_ip_blocked)(client_ip):
                raise AccessDeniedError("Access denied.")
        except AuthenticationError, AccessDeniedError:
            await self._reject("Authentication failed.", code=4401)
            return
        except Exception:
            logger.exception("Unexpected error authenticating security WebSocket")
            await self._reject("Authentication failed.", code=4401)
            return

        self.authenticated = True
        self.scope["user"] = user
        self.scope["device"] = device
        task = getattr(self, "_auth_timeout", None)
        if task and not task.done():
            task.cancel()

        groups = [user_group(user.id), device_group(device.id), permissions_group(user.id)]
        if client_ip:
            groups.append(ip_group(client_ip))
        for group in groups:
            await self.channel_layer.group_add(group, self.channel_name)
        self.groups_joined = groups

        await self.send_json(
            {
                "type": "security.authenticated",
                "user_id": str(user.id),
                "device_id": device.device_id,
            }
        )

    async def _reject(self, message: str, *, code: int) -> None:
        await self.send_json({"type": "security.error", "message": message})
        await self.close(code=code)

    async def permissions_updated(self, event):
        await self.send_json(
            {
                "type": "permissions.updated",
                "version": event.get("version"),
                "permissions": event.get("permissions", []),
            }
        )

    async def security_blocked(self, event):
        await self.send_json(
            {
                "type": "security.blocked",
                "scope": event.get("scope", ""),
                "message": event.get("message", "Access denied."),
            }
        )
        await self.close(code=4003)
