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


# ── One look for every Arrow email: the app's teal and ink on its cool off-white, a white card on a hairline ──
# Email clients ignore stylesheets and web fonts, so everything is inline, laid out with tables, in system fonts.
_INK, _MUTED, _FAINT, _LINE, _BG, _TEAL, _TEAL_DARK, _TINT = (
    "#14201f", "#4b5353", "#6b7473", "#e1e7e7", "#f7f9f9", "#3f8f90", "#2b6b6c", "#e8f2f2")
_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
_MONO = "'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace"


def _email_html(preview: str, heading: str, body: str, footer: str) -> str:
    """The shared frame: hidden inbox preview, wordmark, heading, body, small footer."""
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>{heading}</title></head>
<body style="margin:0;padding:0;background:{_BG};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:{_BG};">{preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:{_BG};">
  <tr><td align="center" style="padding:40px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
      <tr><td style="padding:0 4px 18px;font-family:{_FONT};font-size:20px;font-weight:700;letter-spacing:-0.3px;color:{_INK};">
        <span style="color:{_TEAL};">&#8599;</span>&nbsp;Arrow</td></tr>
      <tr><td style="background:#ffffff;border:1px solid {_LINE};border-radius:14px;padding:32px 32px 28px;font-family:{_FONT};color:{_INK};">
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;font-weight:600;letter-spacing:-0.3px;color:{_INK};">{heading}</h1>
        {body}
      </td></tr>
      <tr><td style="padding:18px 4px 0;font-family:{_FONT};font-size:12px;line-height:1.6;color:{_FAINT};">{footer}</td></tr>
    </table>
  </td></tr>
</table>
</body></html>"""


def _p(text: str, size: int = 15, color: str = None, margin: str = "0 0 16px") -> str:
    return f'<p style="margin:{margin};font-size:{size}px;line-height:1.6;color:{color or _MUTED};">{text}</p>'


def _code_box(code: str) -> str:
    return (f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px;"><tr>'
            f'<td style="background:{_TINT};border-radius:10px;padding:16px 26px;font-family:{_MONO};font-size:32px;'
            f'font-weight:700;letter-spacing:8px;color:{_INK};">{code}</td></tr></table>')


def _button(href: str, label: str) -> str:
    return (f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px;"><tr>'
            f'<td style="background:{_TEAL_DARK};border-radius:8px;">'
            f'<a href="{href}" style="display:inline-block;padding:12px 22px;font-family:{_FONT};font-size:15px;'
            f'font-weight:600;color:#ffffff;text-decoration:none;">{label}</a></td></tr></table>')


def _code_email(heading: str, intro: str, code: str, minutes: int, footer_note: str) -> str:
    return _email_html(
        preview=f"Your code is {code}. It expires in {minutes} minutes.",
        heading=heading,
        body=_p(intro) + _code_box(code) + _p(f"The code expires in {minutes} minutes.", 13, _FAINT, "0"),
        footer=footer_note,
    )


def _build_otp_message(code: str) -> tuple[str, str, str]:
    subject = "Your Arrow password reset code"
    plain = (
        f"Your Arrow password reset code is: {code}\n\n"
        "This code expires in 15 minutes. "
        "If you didn't request a password reset, you can ignore this email."
    )
    html = _code_email("Reset your password", "Enter this code in Arrow to choose a new password.", code, 15,
                       "If you didn't ask to reset your password, you can ignore this email. Your password hasn't changed.")
    return subject, plain, html


def build_scholarship_reminder_message(scholarship_name: str, deadline_label: str, official_url: str) -> tuple[str, str, str]:
    subject = f"{scholarship_name}: the deadline is {deadline_label}"
    plain = (
        f"The application deadline for {scholarship_name} is {deadline_label}.\n\n"
        f"Apply on the official page: {official_url}\n\n"
        "You're getting this because you asked Arrow to remind you about this scholarship."
    )
    detail = (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
              f'style="margin:4px 0 20px;border:1px solid {_LINE};border-radius:10px;">'
              f'<tr><td style="padding:16px 18px;font-family:{_FONT};">'
              f'<div style="font-size:16px;font-weight:600;line-height:1.4;color:{_INK};">{scholarship_name}</div>'
              f'<div style="margin-top:6px;font-size:14px;color:{_MUTED};">Deadline&nbsp;&nbsp;'
              f'<strong style="color:{_INK};">{deadline_label}</strong></div></td></tr></table>')
    html = _email_html(
        preview=f"{scholarship_name} closes on {deadline_label}.",
        heading="A scholarship deadline is coming up",
        body=(_p("You asked Arrow to remind you about this one:") + detail
              + _button(official_url, "Open the official page")
              + _p("Check the page for the exact rules and what to send before you apply.", 13, _FAINT, "0")),
        footer="You're getting this because you asked Arrow to remind you about this scholarship.",
    )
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
    subject = "Your Arrow sign-in code"
    plain = (
        f"Your Arrow sign-in verification code is: {code}\n\n"
        "This code expires in 10 minutes. "
        "If you didn't just try to sign in, you can safely ignore this email; your account is still secure."
    )
    html = _code_email("Your sign-in code", "Enter this code in Arrow to finish signing in.", code, 10,
                       "If you didn't just try to sign in to Arrow, you can ignore this email. Your account is still secure.")
    return subject, plain, html


def send_register_otp_email(to_email: str, code: str) -> None:
    """The code that confirms a new account's email address before the account is created."""
    subject = "Confirm your email for Arrow"
    plain = (f"Your Arrow sign-up code is: {code}\n\nIt expires in 10 minutes. "
             "If you didn't just create an Arrow account, ignore this email: no account is made without the code.")
    html = _code_email("Confirm your email", "Enter this code in Arrow to finish creating your account.", code, 10,
                       "If you didn't just create an Arrow account, you can ignore this email: no account is made without the code.")
    send_email(to_email, subject, plain, html, log_label="Sign-up OTP")


def send_login_otp_email(to_email: str, code: str) -> None:
    """Send a sign-in (2FA) verification code — distinct copy from the
    password-reset OTP so a user doesn't confuse the two flows."""
    subject, plain, html = _build_login_otp_message(code)
    send_email(to_email, subject, plain, html, log_label="Login OTP")
