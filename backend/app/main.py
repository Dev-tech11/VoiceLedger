"""FastAPI application entry point for VoiceLedger."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import Base, SessionLocal, engine
from app.models import AppSetting
from app.routers import customers, health, reports, settings as settings_router, transactions, voice


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database schema and default settings row on startup."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if not db.get(AppSetting, 1):
            db.add(AppSetting(id=1))
            db.commit()
    finally:
        db.close()
    yield


app = FastAPI(
    title="VoiceLedger API",
    description="Voice-first bookkeeping backend for Indian micro and small businesses.",
    version="2.0.0",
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
app.include_router(reports.router)
app.include_router(settings_router.router)
