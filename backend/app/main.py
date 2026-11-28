"""iFind — Campus Lost & Found System."""

import asyncio
import logging
import sys
from contextlib import asynccontextmanager

# On Windows, psycopg async requires SelectorEventLoop instead of ProactorEventLoop
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.config import settings
from app.database import async_session_factory
from app.limiter import limiter
from app.routers import account, admin, auth, chat, matches, notifications, reports, stats
from app.services.auth import seed_admin

logger = logging.getLogger("ifind")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup: seed admin if configured. Shutdown: cleanup."""
    # Seed admin from env vars on startup
    if settings.ADMIN_EMAIL and settings.ADMIN_PASSWORD:
        try:
            async with async_session_factory() as db:
                await seed_admin(
                    db,
                    email=settings.ADMIN_EMAIL,
                    password=settings.ADMIN_PASSWORD,
                    full_name=settings.ADMIN_FULL_NAME,
                )
                logger.info("Admin seed check completed.")
        except Exception:
            logger.exception("Failed to seed admin — database might not be ready.")

    yield  # app is running

    logger.info("Shutting down iFind.")


app = FastAPI(
    title="iFind API",
    description="Campus Lost & Found System with smart matching",
    version="0.1.0",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Rate limiting
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Routers
app.include_router(auth.router, prefix="/api")
app.include_router(reports.router, prefix="/api")
app.include_router(account.router, prefix="/api")
app.include_router(matches.router, prefix="/api")
app.include_router(notifications.router, prefix="/api")
app.include_router(chat.router, prefix="/api")
app.include_router(admin.router, prefix="/api")
app.include_router(stats.router, prefix="/api")


@app.get("/api/health")
async def health_check():
    """Simple health check endpoint."""
    return {"status": "ok", "service": "ifind"}
