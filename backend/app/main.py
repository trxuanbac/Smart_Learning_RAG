"""FastAPI application composition and lifecycle."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.v1 import router
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.services.document_processing import create_document_worker
from app.core.error_handlers import register_error_handlers
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import HTMLResponse
from app.operations.request_metrics import RequestMetrics, RequestMetricsMiddleware

logger = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create the API shell without opening databases or loading RAG providers."""
    configuration = settings if settings is not None else get_settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        """Initialize application logging for the ASGI server lifecycle."""
        configure_logging(configuration.log_level)
        configuration.validate_production()
        worker = None
        if configuration.background_document_processing:
            worker = create_document_worker(configuration)
            application.state.document_processing_worker = worker
            worker.start()
        logger.info("Application started")
        try:
            yield
        finally:
            if worker is not None:
                worker.close()
            research_service = getattr(application.state, "research_service", None)
            if research_service is not None:
                research_service.close()
            logger.info("Application stopped")

    application = FastAPI(
        title=configuration.app_name,
        version="0.1.0",
        lifespan=lifespan,
        docs_url=f"{configuration.api_v1_prefix}/docs",
        redoc_url=f"{configuration.api_v1_prefix}/redoc",
        openapi_url=f"{configuration.api_v1_prefix}/openapi.json",
        swagger_ui_oauth2_redirect_url=f"{configuration.api_v1_prefix}/docs/oauth2-redirect",
    )
    application.state.settings = configuration
    application.state.request_metrics = RequestMetrics()
    application.add_middleware(RequestMetricsMiddleware, collector=application.state.request_metrics)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=configuration.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Total-Count", "X-Request-ID", "Retry-After"],
    )
    register_error_handlers(application)
    application.include_router(router, prefix=configuration.api_v1_prefix)

    @application.get("/docs", include_in_schema=False)
    def documentation() -> HTMLResponse:
        """Keep versioned docs and provide the explicitly requested Swagger entry."""
        return get_swagger_ui_html(
            openapi_url=f"{configuration.api_v1_prefix}/openapi.json",
            title=f"{configuration.app_name} — API",
        )

    @application.get("/health", tags=["Health"])
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
