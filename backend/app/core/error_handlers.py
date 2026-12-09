"""Map safe domain errors to HTTP and keep internal details server-side."""

import logging
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from app.core.chat_errors import public_llm_error_message
from app.core.exceptions import ApplicationError, DomainError, LLMError, UsageLimitError

logger = logging.getLogger(__name__)


def register_error_handlers(application: FastAPI) -> None:
    """Do not serialize exception objects, request inputs or traceback to clients."""

    @application.exception_handler(DomainError)
    async def domain_error(request: Request, exc: DomainError) -> JSONResponse:
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else {}
        if isinstance(exc, UsageLimitError):
            headers["Retry-After"] = str(exc.retry_after)
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": str(exc)},
            headers=headers or None,
        )

    @application.exception_handler(LLMError)
    async def llm_error(request: Request, exc: LLMError) -> JSONResponse:
        logger.warning(
            "Language answer failed: path=%s type=%s", request.url.path, type(exc).__name__
        )
        return JSONResponse(
            status_code=502, content={"detail": public_llm_error_message(exc)}
        )

    @application.exception_handler(RequestValidationError)
    async def validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "detail": [
                    {
                        "loc": list(error["loc"]),
                        "msg": error["msg"],
                        "type": error["type"],
                    }
                    for error in exc.errors()
                ]
            },
        )

    @application.exception_handler(IntegrityError)
    async def integrity_error(request: Request, exc: IntegrityError) -> JSONResponse:
        return JSONResponse(
            status_code=409,
            content={"detail": "Operation conflicts with existing or referenced data"},
        )

    async def internal_error(request: Request, exc: Exception) -> JSONResponse:
        logger.error(
            "Request failed: path=%s type=%s",
            request.url.path,
            type(exc).__name__,
            exc_info=(type(exc), exc, exc.__traceback__),
        )
        return JSONResponse(
            status_code=500, content={"detail": "Internal server error"}
        )

    application.add_exception_handler(ApplicationError, internal_error)
    application.add_exception_handler(SQLAlchemyError, internal_error)
    application.add_exception_handler(Exception, internal_error)
