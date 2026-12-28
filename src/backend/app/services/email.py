"""Brevo transactional email. Backend-only; API key never leaves the server."""
import logging

from app.core.config import get_settings

log = logging.getLogger("atomica.email")


class EmailNotConfigured(RuntimeError):
    pass


class EmailSendError(RuntimeError):
    pass


def _send(to_email: str, to_name: str, subject: str, html: str, text: str) -> None:
    s = get_settings()
    if not s.email_configured:
        raise EmailNotConfigured(
            "Email is not configured yet. Set BREVO_API_KEY, BREVO_SENDER_EMAIL and FRONTEND_URL on the backend."
        )
    import httpx

    try:
        resp = httpx.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={"api-key": s.brevo_api_key, "content-type": "application/json", "accept": "application/json"},
            json={
                "sender": {"name": s.brevo_sender_name, "email": s.brevo_sender_email},
                "to": [{"email": to_email, "name": to_name or to_email}],
                "subject": subject,
                "htmlContent": html,
                "textContent": text,
            },
            timeout=15.0,
        )
    except Exception as exc:  # noqa: BLE001 - never log key/headers
        log.warning("Brevo send failed: %s", type(exc).__name__)
        raise EmailSendError("Could not send email right now. Please try again shortly.") from exc
    if resp.status_code >= 400:
        log.warning("Brevo send rejected with status %s", resp.status_code)
        raise EmailSendError("Could not send email right now. Please try again shortly.")


def _page(title: str, body: str, link: str, cta: str) -> tuple[str, str]:
    html = (
        f"<div style=\"font-family:Georgia,serif;background:#1c1214;color:#f3e9e4;padding:32px\">"
        f"<h1 style=\"color:#e8b4b8\">{title}</h1><p>{body}</p>"
        f"<p><a href=\"{link}\" style=\"background:#7a2e3f;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none\">{cta}</a></p>"
        f"<p style=\"color:#c9a9a9;font-size:13px\">If you did not request this, ignore this email. Link: {link}</p></div>"
    )
    return html, f"{title}\n\n{body}\n\n{cta}: {link}\n\nIf you did not request this, ignore this email."


def send_verification_email(to_email: str, to_name: str, raw_token: str) -> None:
    s = get_settings()
    link = f"{s.public_frontend_url}/verify-email?token={raw_token}"
    html, text = _page("Verify your Atomica email", "Confirm your email to activate your Atomica account. This link expires soon and can be used once.", link, "Verify email")
    _send(to_email, to_name, "Verify your Atomica email", html, text)


def send_password_reset_email(to_email: str, to_name: str, raw_token: str) -> None:
    s = get_settings()
    link = f"{s.public_frontend_url}/reset-password?token={raw_token}"
    html, text = _page("Reset your Atomica password", "Use this link to choose a new password. It expires soon and can be used once.", link, "Reset password")
    _send(to_email, to_name, "Reset your Atomica password", html, text)
