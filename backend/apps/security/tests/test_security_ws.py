import pytest
from asgiref.sync import async_to_sync, sync_to_async
from channels.testing import WebsocketCommunicator

from apps.auth.models import Device
from apps.auth.services.tokens import issue_tokens_for_device
from apps.security.services.blocklist import block_device, block_user_account
from config.asgi import application


def _communicator():
    return WebsocketCommunicator(
        application,
        "/ws/security/",
        headers=[(b"origin", b"http://localhost")],
    )


def _create_device(user, device_id: str):
    return Device.objects.create(
        user=user,
        device_id=device_id,
        created_by=user,
        updated_by=user,
    )


def _auth_message(user, device):
    tokens = issue_tokens_for_device(user=user, device=device)
    return {
        "type": "authenticate",
        "token": tokens["access"],
        "device_id": device.device_id,
    }


@pytest.mark.django_db(transaction=True)
def test_security_ws_authenticates_and_answers_ping(user):
    device = _create_device(user, "ws-device")
    auth_message = _auth_message(user, device)

    async def scenario():
        communicator = _communicator()
        connected, _ = await communicator.connect()
        assert connected
        await communicator.send_json_to(auth_message)
        auth_response = await communicator.receive_json_from(timeout=2)
        assert auth_response == {
            "type": "security.authenticated",
            "user_id": str(user.id),
            "device_id": "ws-device",
        }
        await communicator.send_json_to({"type": "ping"})
        assert await communicator.receive_json_from(timeout=2) == {"type": "pong"}
        await communicator.disconnect()

    async_to_sync(scenario)()


@pytest.mark.django_db(transaction=True)
def test_security_ws_rejects_invalid_token():
    async def scenario():
        communicator = _communicator()
        connected, _ = await communicator.connect()
        assert connected
        await communicator.send_json_to(
            {"type": "authenticate", "token": "invalid-token", "device_id": "x"}
        )
        error = await communicator.receive_json_from(timeout=2)
        assert error == {"type": "security.error", "message": "Authentication failed."}
        close_event = await communicator.receive_output(timeout=2)
        assert close_event["type"] == "websocket.close"
        assert close_event["code"] == 4401
        await communicator.disconnect()

    async_to_sync(scenario)()


@pytest.mark.django_db(transaction=True)
def test_blocking_user_pushes_event_and_closes_live_socket_immediately(user):
    device = _create_device(user, "ws-device")
    auth_message = _auth_message(user, device)

    async def scenario():
        communicator = _communicator()
        connected, _ = await communicator.connect()
        assert connected
        await communicator.send_json_to(auth_message)
        auth_response = await communicator.receive_json_from(timeout=2)
        assert auth_response["type"] == "security.authenticated"

        await sync_to_async(block_user_account)(user=user, reason="ws-test")

        event = await communicator.receive_json_from(timeout=3)
        assert event["type"] == "security.blocked"
        assert event["scope"] in {"user", "device", "ip"}
        assert event["message"] == "Access denied."
        close_event = await communicator.receive_output(timeout=2)
        assert close_event["type"] == "websocket.close"
        assert close_event["code"] == 4003
        await communicator.disconnect()

    async_to_sync(scenario)()


@pytest.mark.django_db(transaction=True)
def test_blocking_one_device_closes_only_that_device_socket(user):
    device_one = _create_device(user, "device-1")
    device_two = _create_device(user, "device-2")
    auth_one = _auth_message(user, device_one)
    auth_two = _auth_message(user, device_two)

    async def scenario():
        comm_one = _communicator()
        comm_two = _communicator()
        assert (await comm_one.connect())[0]
        assert (await comm_two.connect())[0]

        await comm_one.send_json_to(auth_one)
        await comm_two.send_json_to(auth_two)
        assert (await comm_one.receive_json_from(timeout=2))["type"] == "security.authenticated"
        assert (await comm_two.receive_json_from(timeout=2))["type"] == "security.authenticated"

        await sync_to_async(block_device)(device_id="device-1", reason="lost-device")

        event = await comm_one.receive_json_from(timeout=3)
        assert event["type"] == "security.blocked"
        assert event["scope"] == "device"
        close_event = await comm_one.receive_output(timeout=2)
        assert close_event["type"] == "websocket.close"
        assert close_event["code"] == 4003

        # Second device is unaffected and still responds on the same channel.
        await comm_two.send_json_to({"type": "ping"})
        assert await comm_two.receive_json_from(timeout=2) == {"type": "pong"}
        await comm_two.disconnect()
        await comm_one.disconnect()

    async_to_sync(scenario)()


@pytest.mark.django_db(transaction=True)
def test_blocked_device_cannot_authenticate_security_ws(user):
    device = _create_device(user, "blocked-device")
    auth_message = _auth_message(user, device)
    block_device(device_id="blocked-device", reason="pre-blocked")

    async def scenario():
        communicator = _communicator()
        connected, _ = await communicator.connect()
        assert connected
        await communicator.send_json_to(auth_message)
        error = await communicator.receive_json_from(timeout=2)
        assert error == {"type": "security.error", "message": "Authentication failed."}
        await communicator.disconnect()

    async_to_sync(scenario)()
