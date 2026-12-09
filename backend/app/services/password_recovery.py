"""Optional SMTP transport. Reset secrets go only into an actual outbound email."""

from email.message import EmailMessage
import smtplib
import ssl
from urllib.parse import urlencode, urlsplit

from app.core.config import Settings
from app.core.exceptions import ServiceUnavailableError


def password_recovery_enabled(settings: Settings) -> bool:
    """A recovery link always uses the server's trusted frontend configuration."""
    try:
        frontend = urlsplit(settings.frontend_base_url)
        password = settings.smtp_password
        password_value = (
            password.get_secret_value() if hasattr(password, "get_secret_value") else password
        )
        return bool(
            settings.smtp_host.strip()
            and settings.smtp_from_email.strip()
            and "@" in settings.smtp_from_email
            and not any(char in settings.smtp_from_email for char in "\r\n")
            and frontend.scheme in {"http", "https"}
            and frontend.hostname
            and not frontend.username
            and not frontend.password
            and not frontend.query
            and not frontend.fragment
            and (settings.app_env != "production" or frontend.scheme == "https")
            and (settings.app_env != "production" or settings.smtp_ssl or settings.smtp_starttls)
            and bool(settings.smtp_username) == bool(password_value)
            and not (settings.smtp_ssl and settings.smtp_starttls)
            and 1 <= settings.smtp_port <= 65535
            and settings.smtp_timeout_seconds > 0
            and settings.password_reset_token_minutes > 0
            and settings.password_reset_cooldown_seconds > 0
        )
    except (AttributeError, TypeError, ValueError):
        return False


class SmtpPasswordResetMailer:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def send(self, email: str, token: str) -> None:
        settings = self.settings
        if not password_recovery_enabled(settings):
            raise ServiceUnavailableError("Password recovery is currently unavailable")
        # A fragment avoids sending the token to the frontend server or referrer logs.
        link = (
            settings.frontend_base_url.rstrip("/")
            + "/reset-password#"
            + urlencode({"token": token})
        )
        message = EmailMessage()
        message["Subject"] = "Đặt lại mật khẩu Smart Learning RAG"
        message["From"] = settings.smtp_from_email
        message["To"] = email
        message.set_content(
            "Bạn đã yêu cầu đặt lại mật khẩu Smart Learning RAG.\n\n"
            f"Mở liên kết sau trong {settings.password_reset_token_minutes} phút:\n{link}\n\n"
            "Nếu bạn không gửi yêu cầu này, hãy bỏ qua email."
        )
        context = ssl.create_default_context()
        transport = smtplib.SMTP_SSL if settings.smtp_ssl else smtplib.SMTP
        options = {"timeout": settings.smtp_timeout_seconds}
        if settings.smtp_ssl:
            options["context"] = context
        with transport(settings.smtp_host, settings.smtp_port, **options) as connection:
            if settings.smtp_starttls:
                connection.starttls(context=context)
            if settings.smtp_username:
                password = settings.smtp_password
                connection.login(settings.smtp_username, password.get_secret_value())
            connection.send_message(message)
