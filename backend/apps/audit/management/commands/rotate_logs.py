from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.audit.models import AuditLog, ErrorLog


class Command(BaseCommand):
    help = (
        "Prune audit and error logs older than the retention period "
        "(default LOG_RETENTION_DAYS=90) in batches."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--retention-days",
            type=int,
            default=None,
            help="Override LOG_RETENTION_DAYS for this run.",
        )
        parser.add_argument(
            "--batch-size",
            type=int,
            default=5000,
            help="Rows deleted per batch (default 5000).",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report how many rows would be deleted without deleting.",
        )

    def handle(self, *args, **options):
        retention_days = options["retention_days"]
        if retention_days is None:
            retention_days = getattr(settings, "LOG_RETENTION_DAYS", 90)
        if retention_days < 1:
            raise ValueError("retention days must be >= 1")
        batch_size = max(1, options["batch_size"])
        cutoff = timezone.now() - timedelta(days=retention_days)

        for model, label in ((AuditLog, "audit logs"), (ErrorLog, "error logs")):
            queryset = model.all_objects.filter(created_at__lt=cutoff)
            total = queryset.count()
            if options["dry_run"]:
                self.stdout.write(
                    f"[dry-run] {total} {label} older than {retention_days} days "
                    f"would be deleted (cutoff {cutoff.isoformat()})"
                )
                continue
            deleted = 0
            while True:
                ids = list(queryset.values_list("pk", flat=True)[:batch_size])
                if not ids:
                    break
                queryset.filter(pk__in=ids).hard_delete()
                deleted += len(ids)
            if total:
                self.stdout.write(
                    self.style.SUCCESS(
                        f"Deleted {deleted}/{total} {label} older than {retention_days} days"
                    )
                )
            else:
                self.stdout.write(f"No {label} older than {retention_days} days")
