from django.db import models
from django.utils import timezone


def _soft_delete_values(queryset) -> dict:
    now = timezone.now()
    values = {"deleted_at": now}
    if any(field.name == "updated_at" for field in queryset.model._meta.fields):
        values["updated_at"] = now
    return values


class SoftDeleteQuerySet(models.QuerySet):
    """QuerySet with soft-delete helpers."""

    def alive(self):
        return self.filter(deleted_at__isnull=True)

    def deleted(self):
        return self.filter(deleted_at__isnull=False)

    def delete(self):
        """Soft-delete every row in this queryset."""
        count = self.count()
        if count:
            self.update(**_soft_delete_values(self))
        return count, {self.model._meta.label: count}

    def hard_delete(self):
        """Permanently remove rows (bypasses soft delete)."""
        return super().delete()

    def restore(self):
        """Restore soft-deleted rows; returns the number updated."""
        values = {"deleted_at": None}
        if any(field.name == "updated_at" for field in self.model._meta.fields):
            values["updated_at"] = timezone.now()
        return self.update(**values)


class SoftDeleteManager(models.Manager.from_queryset(SoftDeleteQuerySet)):
    """Default manager: excludes soft-deleted rows."""

    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)

    def with_deleted(self):
        """Unfiltered queryset including soft-deleted rows."""
        return SoftDeleteQuerySet(self.model, using=self._db)

    def only_deleted(self):
        """Queryset of only soft-deleted rows."""
        return self.with_deleted().filter(deleted_at__isnull=False)


class AllObjectsManager(models.Manager.from_queryset(SoftDeleteQuerySet)):
    """Unfiltered manager: includes soft-deleted rows."""
