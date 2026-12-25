from datetime import timedelta
from io import StringIO

import pytest
from django.conf import settings
from django.core.management import call_command
from django.utils import timezone

from apps.audit.models import AuditLog, ErrorLog


def _create_logs():
    old_audit = AuditLog.objects.create(action="old.audit", outcome="success")
    recent_audit = AuditLog.objects.create(action="recent.audit", outcome="success")
    old_error = ErrorLog.objects.create(error_type="domain_error", message="old error")
    recent_error = ErrorLog.objects.create(error_type="domain_error", message="recent error")
    old_time = timezone.now() - timedelta(days=91)
    AuditLog.all_objects.filter(pk=old_audit.pk).update(created_at=old_time)
    ErrorLog.all_objects.filter(pk=old_error.pk).update(created_at=old_time)
    return old_audit, recent_audit, old_error, recent_error


@pytest.mark.django_db
def test_log_retention_settings_defaults():
    assert settings.LOG_RETENTION_DAYS == 90
    file_handler = settings.LOGGING["handlers"]["file"]
    assert file_handler["class"] == "logging.handlers.TimedRotatingFileHandler"
    assert file_handler["when"] == "midnight"
    assert file_handler["backupCount"] == 90


@pytest.mark.django_db
def test_rotate_logs_deletes_rows_older_than_90_days_keeps_recent():
    old_audit, recent_audit, old_error, recent_error = _create_logs()
    out = StringIO()

    call_command("rotate_logs", stdout=out)

    assert not AuditLog.all_objects.filter(pk=old_audit.pk).exists()
    assert not ErrorLog.all_objects.filter(pk=old_error.pk).exists()
    assert AuditLog.objects.filter(pk=recent_audit.pk).exists()
    assert ErrorLog.objects.filter(pk=recent_error.pk).exists()
    assert "Deleted 1/1 audit logs older than 90 days" in out.getvalue()
    assert "Deleted 1/1 error logs older than 90 days" in out.getvalue()


@pytest.mark.django_db
def test_rotate_logs_dry_run_does_not_delete():
    old_audit, _recent_audit, old_error, _recent_error = _create_logs()
    out = StringIO()
    call_command("rotate_logs", "--dry-run", stdout=out)
    assert AuditLog.all_objects.filter(pk=old_audit.pk).exists()
    assert ErrorLog.all_objects.filter(pk=old_error.pk).exists()
    assert "[dry-run]" in out.getvalue()


@pytest.mark.django_db
def test_rotate_logs_custom_retention_and_batch_size():
    logs = []
    for index in range(3):
        entry = AuditLog.objects.create(action=f"old.batch.{index}", outcome="success")
        AuditLog.all_objects.filter(pk=entry.pk).update(
            created_at=timezone.now() - timedelta(days=2)
        )
        logs.append(entry)
    recent = AuditLog.objects.create(action="recent.batch", outcome="success")

    call_command(
        "rotate_logs",
        "--retention-days",
        "1",
        "--batch-size",
        "1",
        stdout=StringIO(),
    )
    for entry in logs:
        assert not AuditLog.all_objects.filter(pk=entry.pk).exists()
    assert AuditLog.objects.filter(pk=recent.pk).exists()
