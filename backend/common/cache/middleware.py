import logging

from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponse

from common.cache.services import build_cache_key

logger = logging.getLogger(__name__)


class ResponseCacheMiddleware:
    """Centralized Redis response cache for authenticated GET API views."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        try:
            cache_key = build_cache_key(request)
        except Exception:
            logger.exception("Failed to build API response cache key")
            cache_key = None

        if cache_key:
            try:
                cached = cache.get(cache_key)
                if cached:
                    response = HttpResponse(
                        cached["content"],
                        status=cached.get("status", 200),
                        content_type=cached.get("content_type", "application/json"),
                    )
                    response["X-Cache"] = "HIT"
                    return response
            except Exception:
                logger.exception("Failed reading API response cache")

        response = self.get_response(request)

        if (
            cache_key
            and response.status_code == 200
            and "application/json" in response.get("Content-Type", "")
            and not getattr(response, "streaming", False)
        ):
            try:
                response["X-Cache"] = "MISS"
                cache.set(
                    cache_key,
                    {
                        "content": response.content,
                        "status": response.status_code,
                        "content_type": response.get("Content-Type", "application/json"),
                    },
                    timeout=settings.API_RESPONSE_CACHE_TTL_SECONDS,
                )
            except Exception:
                logger.exception("Failed writing API response cache")
        return response
