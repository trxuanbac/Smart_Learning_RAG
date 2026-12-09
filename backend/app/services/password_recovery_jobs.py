"""In-process recovery jobs own their sessions and run after the HTTP response."""

import logging

from app.core.config import Settings
from app.db.session import get_session_factory
from app.repositories.user_repository import UserRepository
from app.schemas.auth import ForgotPasswordRequest
from app.services.auth_service import AuthService

logger = logging.getLogger(__name__)


def run_password_recovery(data: ForgotPasswordRequest, settings: Settings) -> None:
    """Never capture a request session or ORM object in a background job."""
    try:
        with get_session_factory(settings)() as session:
            AuthService(UserRepository(session), settings).forgot_password(data)
    except Exception:
        # Uniform response is already sent. Never log email, token or transport details.
        logger.warning("Password recovery request could not be processed")
