from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any


@dataclass
class RequestContext:
    request_id: str | None = None
    method: str = ""
    path: str = ""
    ip_address: str | None = None
    device_id: str = ""
    device_ip: str | None = None
    mac_address: str = ""
    os: str = ""
    os_version: str = ""
    app_version: str = ""
    user: Any | None = None
    actor_email: str = ""


_current_request_context: ContextVar[RequestContext | None] = ContextVar(
    "current_request_context",
    default=None,
)


def get_request_context() -> RequestContext | None:
    return _current_request_context.get()


def set_request_context(context: RequestContext):
    return _current_request_context.set(context)


def reset_request_context(token) -> None:
    _current_request_context.reset(token)


def update_request_context(
    *,
    user=None,
    actor_email: str = "",
    device_id: str = "",
    device_ip: str | None = None,
    mac_address: str = "",
    os: str = "",
    os_version: str = "",
    app_version: str = "",
) -> None:
    context = get_request_context()
    if context is None:
        return
    if user is not None:
        context.user = user
        context.actor_email = getattr(user, "email", "") or actor_email or context.actor_email
    elif actor_email:
        context.actor_email = actor_email
    if device_id:
        context.device_id = device_id
    if device_ip:
        context.device_ip = device_ip
    if mac_address:
        context.mac_address = mac_address
    if os:
        context.os = os
    if os_version:
        context.os_version = os_version
    if app_version:
        context.app_version = app_version
