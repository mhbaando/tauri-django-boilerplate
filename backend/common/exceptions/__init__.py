class DomainError(Exception):
    """Base class for domain/business-rule violations."""


class AuthenticationError(DomainError):
    """Authentication failed (invalid credentials, invalid/expired token, device mismatch)."""


class AccessDeniedError(DomainError):
    """Access is denied by the security blocklist (user/device/IP blocked)."""


class NotFoundError(DomainError):
    """Requested resource does not exist."""


class ConflictError(DomainError):
    """Operation conflicts with existing state (e.g. duplicate unique value)."""


class ValidationError(DomainError):
    """Input or business-rule validation failed."""


class TooManyRequestsError(DomainError):
    """Rate limit / cooldown is active; retry later."""
