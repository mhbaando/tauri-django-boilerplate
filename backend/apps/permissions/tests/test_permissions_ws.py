import pytest
from asgiref.sync import async_to_sync, sync_to_async
from channels.testing import WebsocketCommunicator

from apps.auth.models import Device
from apps.auth.services.tokens import issue_tokens_for_device
from apps.permissions.services.cache import get_permission_version
from apps.permissions.services.groups import (
    add_user_to_group,
    create_group,
    set_group_permissions,
)
from apps.users.models import User
from config.asgi import application

PASSWORD = "Str0ng-Passw0rd!42"


def _communicator():
    return WebsocketCommunicator(
        application,
        "/ws/security/",
        headers=[(b"origin", b"http://localhost")],
    )


@pytest.mark.django_db(transaction=True)
def test_permission_change_is_pushed_over_websocket_and_updates_version():
    user = User.objects.create_user(email="ws-perms@example.com", password=PASSWORD)
    device = Device.objects.create(user=user, device_id="perms-device")
    tokens = issue_tokens_for_device(user=user, device=device)

    group = create_group(name="WS Editors")
    set_group_permissions(
        group=group,
        permission_names=["users.view_user"],
    )

    async def scenario():
        communicator = _communicator()
        connected, _ = await communicator.connect()
        assert connected
        await communicator.send_json_to(
            {
                "type": "authenticate",
                "token": tokens["access"],
                "device_id": "perms-device",
            }
        )
        auth = await communicator.receive_json_from(timeout=2)
        assert auth["type"] == "security.authenticated"

        version_before = await sync_to_async(get_permission_version)()
        await sync_to_async(add_user_to_group)(group=group, user=user)
        event = await communicator.receive_json_from(timeout=3)
        assert event["type"] == "permissions.updated"
        assert event["version"] > version_before
        assert "users.view_user" in event["permissions"]

        # Permission change on the group pushes another live update.
        await sync_to_async(set_group_permissions)(
            group=group,
            permission_names=["users.view_user", "users.change_user"],
        )
        event_two = await communicator.receive_json_from(timeout=3)
        assert event_two["type"] == "permissions.updated"
        assert event_two["version"] > event["version"]
        assert {
            "users.view_user",
            "users.change_user",
        }.issubset(set(event_two["permissions"]))

        # Socket stays open after permission updates.
        await communicator.send_json_to({"type": "ping"})
        assert await communicator.receive_json_from(timeout=2) == {"type": "pong"}
        await communicator.disconnect()

    async_to_sync(scenario)()
