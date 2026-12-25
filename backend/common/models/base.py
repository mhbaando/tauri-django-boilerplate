from .mixins import AuditUserMixin, SoftDeleteMixin, TimestampMixin, UUIDMixin


class BaseModel(UUIDMixin, TimestampMixin, AuditUserMixin, SoftDeleteMixin):
    """Common abstract base for every domain model.

    Provides:
    - UUID primary key (`id`)
    - `created_at` / `updated_at` timestamps
    - `created_by` / `updated_by` audit FKs (nullable)
    - soft delete (`deleted_at`, `is_deleted`, `delete()`, `restore()`, `hard_delete()`)

    Querying:
    - `Model.objects` — alive rows only (soft-deleted excluded)
    - `Model.all_objects` — everything including soft-deleted rows
    - `Model.objects.with_deleted()`, `Model.objects.only_deleted()`
    - `Model.all_objects.deleted()`, `Model.all_objects.alive()`, `Model.all_objects.hard_delete()`
    """

    class Meta:
        abstract = True
        base_manager_name = "all_objects"
        default_manager_name = "objects"
