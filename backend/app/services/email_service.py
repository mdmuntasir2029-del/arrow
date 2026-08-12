import os
import smtplib
import socket
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASS = os.getenv("SMTP_PASS", "")
FROM_EMAIL = os.getenv("FROM_EMAIL", "") or SMTP_USER


class EmailDeliveryError(Exception):
    """Raised when the SMTP server itself couldn't be reached (DNS/network/timeout),
    as opposed to a protocol-level failure like bad credentials — so callers can
    surface a specific "network issue" message instead of a generic failure."""


def _connect_smtp_ipv4(host: str, port: int, timeout: int = 10) -> smtplib.SMTP:
    """
    Some hosts (Railway included) only route outbound IPv4, but SMTP hosts like
    smtp.gmail.com resolve to both an A and an AAAA record — connecting by
    hostname lets the OS pick the IPv6 address and fail with
    "Network is unreachable" before credentials are ever checked. Resolve to
    an IPv4 address explicitly and connect to that, while restoring the
    original hostname afterwards so STARTTLS still verifies the certificate
    against "smtp.gmail.com" rather than the raw IP.
    """
    ipv4_addr = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)[0][4][0]
    smtp = smtplib.SMTP(timeout=timeout)
    smtp.connect(ipv4_addr, port)
    smtp._host = host
    return smtp


def send_otp_email(to_email: str, code: str) -> None:
    """Send a password-reset OTP.  Falls back to stdout when SMTP is not configured."""
    if not SMTP_USER or not SMTP_PASS:
        print(f"[Arrow OTP] Reset code for {to_email}: {code}", flush=True)
        return

    subject = f"Arrow — your password reset code"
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

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = FROM_EMAIL
    msg["To"] = to_email
    msg.attach(MIMEText(plain, "plain"))
    msg.attach(MIMEText(html, "html"))

    try:
        smtp = _connect_smtp_ipv4(SMTP_HOST, SMTP_PORT)
    except OSError as exc:
        raise EmailDeliveryError(f"Could not reach the email server ({SMTP_HOST}:{SMTP_PORT}): {exc}") from exc

    try:
        smtp.starttls()
        smtp.login(SMTP_USER, SMTP_PASS)
        smtp.sendmail(FROM_EMAIL, [to_email], msg.as_string())
    finally:
        smtp.quit()
