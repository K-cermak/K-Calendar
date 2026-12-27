import asyncio
import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI

from app import scheduler
from app.api import admin, auth, calendars, events, feeds, me, notices, oidc, public, tags
from app.branding import REPO_ROOT, get_branding
from app.config import Settings, load_settings
from app.db import Database
from app.errors import ErrorResponse, install_error_handlers
from app.migrations import run_migrations
from app.security import SecurityMiddleware, install_log_redaction
from app.services.auth.oidc import OidcClient
from app.services.auth.throttle import LoginThrottle
from app.services.captcha import CaptchaVerifier
from app.services.notify import push
from app.spa import install_spa
from app.version import VERSION

logger = logging.getLogger(__name__)

API_PREFIX = "/api/v1"
DEFAULT_STATIC_DIR = REPO_ROOT / "frontend" / "dist"


def prepare_data_dir(settings: Settings) -> None:
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    _ = settings.resolved_secret_key


def create_app(settings: Settings | None = None, static_dir: Path | None = None) -> FastAPI:
    settings = settings or load_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
        prepare_data_dir(settings)
        db = Database(settings.database_path)
        run_migrations(db.write_engine)
        with db.writer() as session:
            push.ensure_keys(session, settings)
        app.state.db = db
        task = asyncio.create_task(scheduler.run(app))
        logger.info("Started version %s with data in %s", VERSION, settings.data_dir)
        yield
        task.cancel()
        db.dispose()

    app = FastAPI(
        title=get_branding().name,
        version=VERSION,
        lifespan=lifespan,
        docs_url=f"{API_PREFIX}/docs",
        redoc_url=None,
        openapi_url=f"{API_PREFIX}/openapi.json",
        responses={"default": {"model": ErrorResponse}},
        generate_unique_id_function=lambda route: route.name,
    )
    app.state.settings = settings
    app.state.throttle = LoginThrottle()
    app.state.captcha = CaptchaVerifier(settings)
    app.state.oidc = OidcClient(settings) if settings.oidc_enabled else None
    install_error_handlers(app)
    install_log_redaction()
    app.add_middleware(SecurityMiddleware, base_url=settings.base_url, docs_path=f"{API_PREFIX}/docs")
    for router in (
        public.router,
        auth.router,
        me.router,
        admin.router,
        calendars.router,
        events.router,
        tags.router,
        oidc.router,
    ):
        app.include_router(router, prefix=API_PREFIX)
    app.include_router(feeds.router)
    app.state.static_dir = static_dir or DEFAULT_STATIC_DIR
    app.include_router(notices.router)
    install_spa(app, app.state.static_dir)
    return app
