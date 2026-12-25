import json
import urllib.error
import urllib.request

from django.conf import settings
from django.core.mail import send_mail

from common.exceptions import ValidationError


def _normalize_channel(channel: str) -> str:
    return (channel or "").strip().lower()


def send_whatsapp_message(*, phone: str, message: str) -> None:
    """Send a WhatsApp Cloud API text message to a user's phone number."""
    access_token = (getattr(settings, "WHATSAPP_ACCESS_TOKEN", "") or "").strip()
    phone_number_id = (getattr(settings, "WHATSAPP_PHONE_NUMBER_ID", "") or "").strip()
    if not access_token or not phone_number_id:
        raise ValidationError("WhatsApp delivery is not configured.")

    recipient = "".join(char for char in (phone or "") if char.isdigit())
    if not recipient:
        raise ValidationError("User has no phone number for WhatsApp delivery.")

    base_url = (
        (getattr(settings, "WHATSAPP_API_URL", "https://graph.facebook.com/v22.0") or "")
        .strip()
        .rstrip("/")
    )
    if not base_url:
        raise ValidationError("WhatsApp delivery is not configured.")

    payload = json.dumps(
        {
            "messaging_product": "whatsapp",
            "to": recipient,
            "type": "text",
            "text": {"preview_url": False, "body": message},
        }
    ).encode("utf-8")
    request = urllib.request.Request(
        f"{base_url}/{phone_number_id}/messages",
        data=payload,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            response.read()
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise ValidationError("Could not deliver the message via WhatsApp.") from exc


def send_channel_message(
    *,
    user,
    subject: str,
    message: str,
    channel: str,
) -> str:
    """Deliver a message using the configured channel (``email`` or ``whatsapp``)."""
    selected = _normalize_channel(channel)
    if selected == "email":
        send_mail(
            subject=subject,
            message=message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            fail_silently=False,
        )
        return "email"
    if selected == "whatsapp":
        send_whatsapp_message(phone=getattr(user, "phone", ""), message=message)
        return "whatsapp"
    raise ValidationError("Unsupported delivery channel.")
