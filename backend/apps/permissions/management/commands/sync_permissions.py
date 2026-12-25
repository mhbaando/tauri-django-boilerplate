from django.core.management.base import BaseCommand

from apps.permissions.factory import sync_factory_permissions


class Command(BaseCommand):
    help = "Create/update factory groups and assign built-in Django permissions."

    def handle(self, *args, **options):
        summary = sync_factory_permissions()
        self.stdout.write(
            self.style.SUCCESS(
                "Synced factory permissions: "
                f"{summary['groups_created']} groups created, "
                f"{summary['permissions_assigned']} permissions assigned"
            )
        )
        if summary["missing"]:
            self.stdout.write(
                self.style.WARNING(f"Missing permissions: {', '.join(summary['missing'])}")
            )
