from rest_framework.throttling import SimpleRateThrottle


class SessionStatusThrottle(SimpleRateThrottle):
    """Rate limit splash/block-screen access probes per device + client IP."""

    scope = "session_status"

    def get_cache_key(self, request, view):
        client_ip = request.META.get("REMOTE_ADDR") or "unknown"
        device_id = (request.headers.get("X-Device-Id") or "").strip()[:128]
        return self.cache_format % {
            "scope": self.scope,
            "ident": f"{client_ip}:{device_id}",
        }
