from django.apps import AppConfig


class PermissionsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.permissions"

    def ready(self) -> None:
        from apps.permissions.signals import connect_signals

        connect_signals()
