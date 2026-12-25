import ipaddress
import uuid
from datetime import datetime, timedelta

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from apps.audit.services.audit import record_audit
from apps.security.models import BlockEntry
from apps.security.selectors.blocklist import (
    get_active_block,
    list_active_blocks_for_batch,
)
from apps.security.services.realtime import schedule_block_notification
from common.exceptions import ValidationError

BLOCK_CACHE_PREFIX = "security:block"


def _cache_key(block_type: str, value: str) -> str:
    return f"{BLOCK_CACHE_PREFIX}:{block_type}:{value}"


def invalidate_block_cache(*, block_type: str, value: str) -> None:
    try:
        cache.delete(_cache_key(block_type, value))
    except Exception:
        pass


def _normalize_ip(value: str) -> str:
    raw = (value or "").strip()
    try:
        return str(ipaddress.ip_address(raw))
    except ValueError as exc:
        raise ValidationError("Invalid IP address.") from exc


def _normalize_value(*, block_type: str, value: str) -> str:
    raw = (value or "").strip()
    if not raw:
        raise ValidationError("Blocklist value cannot be blank.")
    if block_type == BlockEntry.BlockType.IP:
        return _normalize_ip(raw)
    if block_type == BlockEntry.BlockType.USER:
        try:
            return str(uuid.UUID(raw))
        except ValueError as exc:
            raise ValidationError("Invalid user id.") from exc
    return raw


def is_blocked(*, block_type: str, value: str | None) -> bool:
    if not value:
        return False
    key = _cache_key(block_type, value)
    try:
        cached = cache.get(key)
        if cached is not None:
            return bool(cached)
    except Exception:
        pass

    entry = get_active_block(block_type=block_type, value=value)
    blocked = entry is not None
    try:
        if blocked:
            ttl = settings.BLOCKLIST_CACHE_TTL_SECONDS
            if entry.expires_at is not None:
                remaining = int((entry.expires_at - timezone.now()).total_seconds())
                ttl = max(1, min(ttl, remaining))
            cache.set(key, True, timeout=ttl)
        else:
            cache.set(key, False, timeout=settings.BLOCKLIST_CACHE_TTL_SECONDS)
    except Exception:
        pass
    return blocked


def is_ip_blocked(value: str | None) -> bool:
    if not value:
        return False
    try:
        normalized = _normalize_ip(value)
    except ValidationError:
        return False
    return is_blocked(block_type=BlockEntry.BlockType.IP, value=normalized)


def is_device_blocked(value: str | None) -> bool:
    if not value:
        return False
    return is_blocked(block_type=BlockEntry.BlockType.DEVICE, value=value.strip())


def is_user_blocked(value: str | None) -> bool:
    if not value:
        return False
    return is_blocked(block_type=BlockEntry.BlockType.USER, value=str(value))


def _auto_expiry() -> datetime | None:
    ttl = getattr(settings, "AUTO_BLOCK_TTL_MINUTES", 0)
    if ttl and ttl > 0:
        return timezone.now() + timedelta(minutes=ttl)
    return None


@transaction.atomic
def _create_block_entry(
    *,
    block_type: str,
    value: str,
    user=None,
    reason: str = "",
    batch_id=None,
    expires_at=None,
    metadata: dict | None = None,
    actor=None,
) -> BlockEntry:
    normalized = _normalize_value(block_type=block_type, value=value)
    existing = get_active_block(block_type=block_type, value=normalized)
    if existing is not None:
        return existing
    entry = BlockEntry.objects.create(
        block_type=block_type,
        value=normalized,
        user=user,
        reason=reason,
        batch_id=batch_id,
        expires_at=expires_at,
        metadata=metadata or {},
        created_by=actor,
        updated_by=actor,
    )
    invalidate_block_cache(block_type=block_type, value=normalized)
    record_audit(
        action="security.block",
        actor=actor,
        target_type=block_type,
        target_id=normalized,
        outcome="success",
        status_code=201,
        changes={
            "after": {
                "block_type": block_type,
                "value": normalized,
                "is_active": True,
                "expires_at": expires_at.isoformat() if expires_at else None,
            }
        },
        metadata={
            "reason": reason or "manual",
            "batch_id": str(batch_id) if batch_id else None,
            "user_id": str(user.id) if user else None,
        },
    )
    schedule_block_notification(block_type=block_type, value=normalized)
    return entry


def block_device(
    *,
    device_id: str,
    reason: str = "manual",
    expires_at=None,
    actor=None,
    batch_id=None,
    user=None,
) -> BlockEntry:
    if not device_id or not device_id.strip():
        raise ValidationError("Device id cannot be blank.")
    return _create_block_entry(
        block_type=BlockEntry.BlockType.DEVICE,
        value=device_id,
        user=user,
        reason=reason,
        batch_id=batch_id,
        expires_at=expires_at,
        actor=actor,
    )


@transaction.atomic
def block_machine(
    *,
    ip_address: str | None,
    device_id: str | None,
    reason: str,
    metadata: dict | None = None,
    expires_at=None,
    actor=None,
) -> list[BlockEntry]:
    batch_id = uuid.uuid4()
    expiry = expires_at if expires_at is not None else _auto_expiry()
    entries: list[BlockEntry] = []
    if device_id and device_id.strip():
        entries.append(
            _create_block_entry(
                block_type=BlockEntry.BlockType.DEVICE,
                value=device_id,
                reason=reason,
                batch_id=batch_id,
                expires_at=expiry,
                metadata=metadata,
                actor=actor,
            )
        )
    if ip_address:
        entries.append(
            _create_block_entry(
                block_type=BlockEntry.BlockType.IP,
                value=ip_address,
                reason=reason,
                batch_id=batch_id,
                expires_at=expiry,
                metadata=metadata,
                actor=actor,
            )
        )
    return entries


@transaction.atomic
def block_user_account(
    *,
    user,
    device_id: str | None = None,
    ip_address: str | None = None,
    reason: str = "wrong_password",
    metadata: dict | None = None,
    expires_at=None,
    actor=None,
) -> list[BlockEntry]:
    from apps.auth.models import Device

    batch_id = uuid.uuid4()
    expiry = expires_at if expires_at is not None else _auto_expiry()
    entries = [
        _create_block_entry(
            block_type=BlockEntry.BlockType.USER,
            value=str(user.id),
            user=user,
            reason=reason,
            batch_id=batch_id,
            expires_at=expiry,
            metadata=metadata,
            actor=actor,
        )
    ]

    device_values = {device.device_id for device in Device.objects.filter(user=user)}
    if device_id and device_id.strip():
        device_values.add(device_id.strip())
    for value in device_values:
        entries.append(
            _create_block_entry(
                block_type=BlockEntry.BlockType.DEVICE,
                value=value,
                user=user,
                reason=reason,
                batch_id=batch_id,
                expires_at=expiry,
                metadata=metadata,
                actor=actor,
            )
        )
    if ip_address:
        entries.append(
            _create_block_entry(
                block_type=BlockEntry.BlockType.IP,
                value=ip_address,
                user=user,
                reason=reason,
                batch_id=batch_id,
                expires_at=expiry,
                metadata=metadata,
                actor=actor,
            )
        )

    user.is_active = False
    user.updated_by = actor
    user.save(update_fields=["is_active", "updated_by", "updated_at"])
    record_audit(
        action="security.user_deactivated",
        actor=actor,
        target_type="user",
        target_id=str(user.id),
        outcome="success",
        status_code=200,
        changes={"is_active": {"before": True, "after": False}},
        metadata={"reason": reason, "batch_id": str(batch_id), "email": user.email},
    )
    return entries


@transaction.atomic
def block_entity(
    *,
    block_type: str,
    value: str,
    reason: str = "manual",
    expires_at=None,
    actor=None,
) -> BlockEntry:
    if block_type == BlockEntry.BlockType.USER:
        from apps.users.models import User

        normalized = _normalize_value(block_type=block_type, value=value)
        user = User.objects.filter(pk=normalized).first()
        if user is None:
            raise ValidationError("User not found.")
        entries = block_user_account(
            user=user,
            reason=reason,
            expires_at=expires_at,
            actor=actor,
        )
        return entries[0]
    if block_type == BlockEntry.BlockType.DEVICE:
        return block_device(
            device_id=value,
            reason=reason,
            expires_at=expires_at,
            actor=actor,
        )
    if block_type == BlockEntry.BlockType.IP:
        return _create_block_entry(
            block_type=block_type,
            value=value,
            reason=reason,
            expires_at=expires_at,
            actor=actor,
        )
    raise ValidationError("Invalid block type.")


@transaction.atomic
def unblock_entry(*, entry: BlockEntry, actor=None) -> BlockEntry:
    targets = [entry]
    if entry.block_type == BlockEntry.BlockType.USER:
        if entry.batch_id:
            targets = [
                entry,
                *list(list_active_blocks_for_batch(entry.batch_id).exclude(pk=entry.pk)),
            ]
        from apps.users.models import User

        user = entry.user or User.all_objects.filter(pk=entry.value).first()
        if user is not None and not user.is_active:
            user.is_active = True
            user.updated_by = actor
            user.save(update_fields=["is_active", "updated_by", "updated_at"])
            record_audit(
                action="security.user_reactivated",
                actor=actor,
                target_type="user",
                target_id=str(user.id),
                outcome="success",
                status_code=200,
                changes={"is_active": {"before": False, "after": True}},
                metadata={"batch_id": str(entry.batch_id) if entry.batch_id else None},
            )
    for item in targets:
        if item.is_active:
            item.is_active = False
            item.updated_by = actor
            item.save(update_fields=["is_active", "updated_by", "updated_at"])
        invalidate_block_cache(block_type=item.block_type, value=item.value)
        record_audit(
            action="security.unblock",
            actor=actor,
            target_type=item.block_type,
            target_id=item.value,
            outcome="success",
            status_code=200,
            changes={"is_active": {"before": True, "after": False}},
            metadata={
                "entry_id": str(item.id),
                "batch_id": str(item.batch_id) if item.batch_id else None,
            },
        )
    return entry


@transaction.atomic
def delete_entry(*, entry: BlockEntry, actor=None) -> None:
    """Unblock active records and remove all block history for this block_type+value.

    Rows are soft-deleted; audit logs are retained.
    """
    entries = list(BlockEntry.objects.filter(block_type=entry.block_type, value=entry.value))
    if not entries:
        return
    active_entries = [item for item in entries if item.is_active]
    for item in active_entries:
        unblock_entry(entry=item, actor=actor)
    invalidate_block_cache(block_type=entry.block_type, value=entry.value)
    entry_ids = [str(item.id) for item in entries]
    for item in entries:
        item.delete()
    record_audit(
        action="security.block_deleted",
        actor=actor,
        target_type=entry.block_type,
        target_id=entry.value,
        outcome="success",
        status_code=200,
        metadata={
            "entry_ids": entry_ids,
            "entry_id": str(entry.id),
            "was_active": bool(active_entries),
            "record_count": len(entries),
        },
    )
