"""FastAPI application entry point for VoiceLedger."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.config import settings
from app.database import SessionLocal, ensure_initialized
from app.models import AppSetting
from app.routers import (
    customers,
    health,
    invoices,
    reports,
    settings as settings_router,
    transactions,
    voice,
)
from app.session import LOCAL_SESSION_ID


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Run safe schema migrations and initialize local settings row on startup."""
    ensure_initialized()
    if not settings.PUBLIC_DEMO_MODE:
        db = SessionLocal()
        try:
            existing = db.scalar(
                select(AppSetting).where(AppSetting.session_id == LOCAL_SESSION_ID)
            )
            if not existing:
                db.add(AppSetting(session_id=LOCAL_SESSION_ID))
                db.commit()
        finally:
            db.close()
    yield


app = FastAPI(
    title="VoiceLedger API",
    description="Voice-first bookkeeping and invoice backend for Indian micro and small businesses.",
    version="2.2.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(voice.router)
app.include_router(transactions.router)
app.include_router(customers.router)
app.include_router(invoices.router)
app.include_router(reports.router)
app.include_router(settings_router.router)
