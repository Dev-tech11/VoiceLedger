"""Database-derived dashboard and date-filtered report endpoints scoped per session."""

from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.query_engine import build_dashboard_summary, build_reports
from app.schemas import DashboardSummary, ReportsResponse
from app.session import get_session_id

router = APIRouter(prefix="/api/reports", tags=["reports"])


@router.get("/dashboard", response_model=DashboardSummary)
def get_dashboard_summary(
    as_of: Optional[date] = Query(default=None),
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Return live dashboard KPIs, recent transactions, and top credit balances."""
    return build_dashboard_summary(db, as_of=as_of, session_id=session_id)


@router.get("/summary", response_model=ReportsResponse)
def get_reports_summary(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Return date-filtered sales, expenses, repayments, credit given, and daily chart points."""
    resolved_end = end_date or date.today()
    resolved_start = start_date or (resolved_end - timedelta(days=6))
    if resolved_start > resolved_end:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="start_date cannot be after end_date.",
        )
    return build_reports(
        db, start_date=resolved_start, end_date=resolved_end, session_id=session_id
    )
