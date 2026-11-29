"""Signed HttpOnly guest session isolation and lightweight public-demo rate/quota guards."""

from __future__ import annotations

from collections import defaultdict, deque
import hashlib
import hmac
import re
import threading
import time
from uuid import uuid4

from fastapi import HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings

SESSION_COOKIE_NAME = "vl_session"
LOCAL_SESSION_ID = "local"
_SID_RE = re.compile(r"^[0-9a-f]{32}$")

_rate_lock = threading.Lock()
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


def _sign_session_id(sid: str) -> str:
    return hmac.new(
        settings.SESSION_SECRET.encode("utf-8"),
        sid.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _verify_cookie_token(token: str) -> str | None:
    if "." not in token:
        return None
    sid, sig = token.split(".", 1)
    if not _SID_RE.match(sid) or not sig:
        return None
    expected = _sign_session_id(sid)
    if hmac.compare_digest(sig, expected):
        return sid
    return None


def _is_https_request(request: Request) -> bool:
    proto = request.headers.get("x-forwarded-proto", "")
    if proto:
        return proto.split(",")[0].strip().lower() == "https"
    return request.url.scheme == "https" or settings.IS_VERCEL


def _set_session_cookie(request: Request, response: Response, sid: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=f"{sid}.{_sign_session_id(sid)}",
        httponly=True,
        samesite="lax",
        secure=_is_https_request(request),
        max_age=60 * 60 * 24 * 7,
        path="/",
    )


def enforce_rate_limit(request: Request, key_suffix: str) -> None:
    """Apply lightweight per-process sliding-window rate limiting in public demo mode."""
    if not settings.PUBLIC_DEMO_MODE:
        return
    client_ip = (
        request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        or (request.client.host if request.client else "unknown")
    )
    bucket_key = f"{client_ip}:{key_suffix}"
    now = time.monotonic()
    cutoff = now - 60.0
    limit = max(30, settings.RATE_LIMIT_MAX_REQUESTS)

    with _rate_lock:
        q = _rate_buckets[bucket_key]
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests in public demo mode. Please wait a moment and retry.",
            )
        q.append(now)


def get_session_id(request: Request, response: Response) -> str:
    """Resolve isolated session ID (`local` for local/Docker, signed cookie in public demo mode)."""
    if not settings.PUBLIC_DEMO_MODE:
        return LOCAL_SESSION_ID

    cached = getattr(request.state, "vl_session_id", None)
    if cached:
        enforce_rate_limit(request, cached)
        return cached

    raw_cookie = request.cookies.get(SESSION_COOKIE_NAME)
    if raw_cookie:
        verified = _verify_cookie_token(raw_cookie)
        if not verified:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired demo session cookie. Refresh the page to start a new session.",
            )
        request.state.vl_session_id = verified
        enforce_rate_limit(request, verified)
        return verified

    new_sid = uuid4().hex
    _set_session_cookie(request, response, new_sid)
    request.state.vl_session_id = new_sid
    enforce_rate_limit(request, new_sid)
    return new_sid


def enforce_session_quota(
    db: Session, model: type, session_id: str, max_items: int, label: str
) -> None:
    """Prevent unbounded database growth inside a single guest demo session."""
    if not settings.PUBLIC_DEMO_MODE:
        return
    current = db.scalar(
        select(func.count(model.id)).where(model.session_id == session_id)
    ) or 0
    if current >= max_items:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Public demo quota reached ({max_items} {label} per guest session).",
        )
