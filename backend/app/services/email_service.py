import os
import smtplib
import socket
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

import httpx

BREVO_API_KEY = os.getenv("BREVO_API_KEY", "")
SENDGRID_API_KEY = os.getenv("SENDGRID_API_KEY", "")

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASS = os.getenv("SMTP_PASS", "")
FROM_EMAIL = os.getenv("FROM_EMAIL", "") or SMTP_USER or "no-reply@arrow.app"


class EmailDeliveryError(Exception):
    """Raised when the email couldn't actually be transmitted — the Brevo/SendGrid
    API unreachable or erroring server-side, or SMTP unreachable/timed out — as
    opposed to a config/credential problem (bad API key, unverified sender, wrong
    SMTP password). Callers surface this specific case as a "network issue"
    message; everything else just logs server-side and fails silently to the client."""


def _build_otp_message(code: str) -> tuple[str, str, str]:
    subject = "Arrow — your password reset code"
    plain = (
        f"Your Arrow password reset code is: {code}\n\n"
        "This code expires in 15 minutes. "
        "If you didn't request a password reset, you can ignore this email."
    )
    html = f"""<!DOCTYPE html>
<html><body style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:40px 24px;color:#1e293b">
  <h2 style="margin:0 0 8px;color:#4f46e5">Reset your Arrow password</h2>
  <p style="margin:0 0 24px;color:#64748b">Enter the code below to set a new password. It expires in 15 minutes.</p>
  <div style="font-size:2.2rem;font-weight:700;letter-spacing:.45rem;color:#1e293b;
              background:#f1f5f9;border-radius:10px;padding:18px;text-align:center">
    {code}
  </div>
  <p style="margin-top:24px;font-size:.82rem;color:#94a3b8">
    If you didn't request this, no action is needed — your password has not changed.
  </p>
</body></html>"""
    return subject, plain, html


def build_scholarship_reminder_message(scholarship_name: str, deadline_label: str, official_url: str) -> tuple[str, str, str]:
    subject = f"Arrow — {scholarship_name} deadline is coming up"
    plain = (
        f"The application deadline for \"{scholarship_name}\" is {deadline_label}.\n\n"
        f"Apply here: {official_url}\n\n"
        "You're getting this because you asked Arrow to remind you about this scholarship."
    )
    html = f"""<!DOCTYPE html>
<html><body style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:40px 24px;color:#1e293b">
  <h2 style="margin:0 0 8px;color:#4f46e5">Scholarship deadline coming up</h2>
  <p style="margin:0 0 20px;color:#64748b">The application deadline for:</p>
  <p style="font-size:1.2rem;font-weight:700;margin:0 0 8px">{scholarship_name}</p>
  <p style="margin:0 0 24px;color:#1e293b">is <strong>{deadline_label}</strong>.</p>
  <a href="{official_url}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;
     padding:10px 20px;border-radius:8px;font-weight:600">Apply now</a>
  <p style="margin-top:28px;font-size:.82rem;color:#94a3b8">
    You're getting this because you asked Arrow to remind you about this scholarship.
  </p>
</body></html>"""
    return subject, plain, html


def _send_via_brevo(to_email: str, subject: str, plain: str, html: str) -> None:
    """Sends via Brevo's HTTP API (plain HTTPS, port 443) instead of SMTP —
    Railway blocks outbound SMTP entirely (ports 587 and 465 both time out),
    but regular HTTPS requests work fine since the app itself runs on HTTPS."""
    payload = {
        "sender": {"email": FROM_EMAIL, "name": "Arrow"},
        "to": [{"email": to_email}],
        "subject": subject,
        "textContent": plain,
        "htmlContent": html,
    }
    try:
        resp = httpx.post(
            "https://api.brevo.com/v3/smtp/email",
            json=payload,
            headers={"api-key": BREVO_API_KEY, "Content-Type": "application/json"},
            timeout=15,
        )
    except httpx.TransportError as exc:
        raise EmailDeliveryError(f"Could not reach Brevo: {exc}") from exc

    if resp.status_code >= 500:
        raise EmailDeliveryError(f"Brevo server error ({resp.status_code}): {resp.text[:300]}")
    if resp.status_code >= 400:
        # Config problem (bad API key, unverified sender, bad payload) — not a
        # network issue, so this stays a generic failure to the caller.
        raise RuntimeError(f"Brevo rejected the request ({resp.status_code}): {resp.text[:300]}")


def _send_via_sendgrid(to_email: str, subject: str, plain: str, html: str) -> None:
    """Sends via SendGrid's HTTP API (plain HTTPS, port 443) instead of SMTP —
    Railway blocks outbound SMTP entirely (ports 587 and 465 both time out),
    but regular HTTPS requests work fine since the app itself runs on HTTPS."""
    payload = {
        "personalizations": [{"to": [{"email": to_email}]}],
        "from": {"email": FROM_EMAIL, "name": "Arrow"},
        "subject": subject,
        "content": [
            {"type": "text/plain", "value": plain},
            {"type": "text/html", "value": html},
        ],
    }
    try:
        resp = httpx.post(
            "https://api.sendgrid.com/v3/mail/send",
            json=payload,
            headers={"Authorization": f"Bearer {SENDGRID_API_KEY}"},
            timeout=15,
        )
    except httpx.TransportError as exc:
        raise EmailDeliveryError(f"Could not reach SendGrid: {exc}") from exc

    if resp.status_code >= 500:
        raise EmailDeliveryError(f"SendGrid server error ({resp.status_code}): {resp.text[:300]}")
    if resp.status_code >= 400:
        # Config problem (bad API key, unverified sender, bad payload) — not a
        # network issue, so this stays a generic failure to the caller.
        raise RuntimeError(f"SendGrid rejected the request ({resp.status_code}): {resp.text[:300]}")


def _connect_smtp(host: str, port: int, timeout: int = 15) -> smtplib.SMTP:
    """
    Some hosts only route outbound IPv4, but SMTP hosts like smtp.gmail.com
    resolve to both an A and an AAAA record — letting the OS pick the IPv6
    address causes a hang or "Network is unreachable" before credentials are
    ever checked. Force IPv4 resolution for the duration of this connection by
    patching socket.getaddrinfo, so the hostname itself is still used
    throughout (correct TLS certificate verification either way). Uses
    implicit TLS (SMTP_SSL) on port 465, STARTTLS on everything else.
    """
    orig_getaddrinfo = socket.getaddrinfo

    def _ipv4_only(h, p, family=0, type=0, proto=0, flags=0):
        return orig_getaddrinfo(h, p, socket.AF_INET, type, proto, flags)

    socket.getaddrinfo = _ipv4_only
    try:
        smtp_cls = smtplib.SMTP_SSL if port == 465 else smtplib.SMTP
        return smtp_cls(host, port, timeout=timeout)
    finally:
        socket.getaddrinfo = orig_getaddrinfo


def _send_via_smtp(to_email: str, subject: str, plain: str, html: str) -> None:
    """Kept as a fallback for hosts that don't block outbound SMTP (e.g. local
    dev, or non-Railway hosts). Not usable on Railway — see _send_via_sendgrid."""
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = FROM_EMAIL
    msg["To"] = to_email
    msg.attach(MIMEText(plain, "plain"))
    msg.attach(MIMEText(html, "html"))

    try:
        smtp = _connect_smtp(SMTP_HOST, SMTP_PORT)
        try:
            if SMTP_PORT != 465:
                smtp.starttls()
            smtp.login(SMTP_USER, SMTP_PASS)
            smtp.sendmail(FROM_EMAIL, [to_email], msg.as_string())
        finally:
            try:
                smtp.quit()
            except Exception:
                pass  # don't let cleanup mask the real error from the try block above
    except smtplib.SMTPException:
        raise  # protocol-level failure (e.g. bad credentials) — not a network issue
    except OSError as exc:
        raise EmailDeliveryError(f"Could not reach the email server ({SMTP_HOST}:{SMTP_PORT}): {exc}") from exc


def send_email(to_email: str, subject: str, plain: str, html: str, *, log_label: str = "Email") -> None:
    """
    Generic email send, used by send_otp_email and by scholarship deadline
    reminders. Falls back to stdout when no provider is configured (local dev).
    Checked in priority order: Brevo, then SendGrid, then SMTP.
    """
    if not BREVO_API_KEY and not SENDGRID_API_KEY and not (SMTP_USER and SMTP_PASS):
        print(f"[Arrow {log_label}] To {to_email}: {subject}\n{plain}", flush=True)
        return

    if BREVO_API_KEY:
        _send_via_brevo(to_email, subject, plain, html)
    elif SENDGRID_API_KEY:
        _send_via_sendgrid(to_email, subject, plain, html)
    else:
        _send_via_smtp(to_email, subject, plain, html)


def send_otp_email(to_email: str, code: str) -> None:
    """Send a password-reset OTP."""
    subject, plain, html = _build_otp_message(code)
    send_email(to_email, subject, plain, html, log_label="OTP")


def _build_login_otp_message(code: str) -> tuple[str, str, str]:
    subject = "Arrow — your sign-in verification code"
    plain = (
        f"Your Arrow sign-in verification code is: {code}\n\n"
        "This code expires in 10 minutes. "
        "If you didn't just try to sign in, you can safely ignore this email — your account is still secure."
    )
    html = f"""<!DOCTYPE html>
<html><body style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:40px 24px;color:#1e293b">
  <h2 style="margin:0 0 8px;color:#4f46e5">Verify it's you</h2>
  <p style="margin:0 0 24px;color:#64748b">Enter the code below to finish signing in to Arrow. It expires in 10 minutes.</p>
  <div style="font-size:2.2rem;font-weight:700;letter-spacing:.45rem;color:#1e293b;
              background:#f1f5f9;border-radius:10px;padding:18px;text-align:center">
    {code}
  </div>
  <p style="margin-top:24px;font-size:.82rem;color:#94a3b8">
    If you didn't just try to sign in to Arrow, you can safely ignore this email — your account is still secure.
  </p>
</body></html>"""
    return subject, plain, html


def send_register_otp_email(to_email: str, code: str) -> None:
    """The code that confirms a new account's email address before the account is created."""
    subject = "Arrow: confirm your email to create your account"
    plain = (f"Your Arrow sign-up code is: {code}\n\nIt expires in 10 minutes. "
             "If you didn't just create an Arrow account, ignore this email: no account is made without the code.")
    html = f"""<!DOCTYPE html>
<html><body style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:40px 24px;color:#14201f">
  <h2 style="margin:0 0 8px;color:#14201f">Confirm your email</h2>
  <p style="margin:0 0 24px;color:#4b5352">Enter this code to finish creating your Arrow account. It expires in 10 minutes.</p>
  <div style="font-size:2.2rem;font-weight:700;letter-spacing:.45rem;color:#14201f;background:#eef4f4;border-radius:10px;padding:18px;text-align:center">{code}</div>
  <p style="margin-top:24px;font-size:.82rem;color:#626a69">If you didn't just create an Arrow account, you can ignore this email: no account is made without the code.</p>
</body></html>"""
    send_email(to_email, subject, plain, html, log_label="Sign-up OTP")


def send_login_otp_email(to_email: str, code: str) -> None:
    """Send a sign-in (2FA) verification code — distinct copy from the
    password-reset OTP so a user doesn't confuse the two flows."""
    subject, plain, html = _build_login_otp_message(code)
    send_email(to_email, subject, plain, html, log_label="Login OTP")
