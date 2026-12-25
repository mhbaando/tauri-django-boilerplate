from django.core.management.base import BaseCommand

from common.cache.services import bump_cache_version, clear_all_response_cache


class Command(BaseCommand):
    help = "Clear centralized API response cache (all entries or selected namespaces)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--namespace",
            action="append",
            default=[],
            help="Namespace to invalidate (repeatable). Omit to clear all API responses.",
        )

    def handle(self, *args, **options):
        namespaces = options["namespace"]
        if namespaces:
            for namespace in sorted(set(namespaces)):
                version = bump_cache_version(namespace)
                self.stdout.write(
                    self.style.SUCCESS(
                        f"Invalidated API cache namespace '{namespace}' (version {version})"
                    )
                )
            return
        version = clear_all_response_cache()
        self.stdout.write(
            self.style.SUCCESS(f"Cleared all API response cache (global version {version})")
        )
