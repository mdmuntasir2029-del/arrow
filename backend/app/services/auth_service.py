import hashlib
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Optional
from passlib.context import CryptContext
from jose import JWTError, jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models import User, RevokedToken

# Never a default written in the code (anyone who read it could sign tokens, admin included). Without SECRET_KEY the
# app makes a random key at start: tokens can't be forged, but everyone is signed out on each restart, so set it.
SECRET_KEY = os.getenv("SECRET_KEY") or ""
if not SECRET_KEY:
    import logging as _logging
    import secrets as _secrets
    SECRET_KEY = _secrets.token_urlsafe(48)
    _logging.getLogger(__name__).warning("SECRET_KEY is not set: using a random key, so sign-ins end on every restart. "
                                         "Set SECRET_KEY in the environment.")
ALGORITHM  = "HS256"
TOKEN_TTL_DAYS = 30

_pwd = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
_bearer = HTTPBearer(auto_error=False)


def hash_password(plain: str) -> str:
    return _pwd.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    return _pwd.verify(plain, hashed)


def create_token(user_id: int) -> str:
    now = datetime.now(timezone.utc)
    expire = now + timedelta(days=TOKEN_TTL_DAYS)
    return jwt.encode({"sub": str(user_id), "iat": now, "exp": expire}, SECRET_KEY, algorithm=ALGORITHM)


def decode_token(token: str) -> int:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return int(payload["sub"])
    except (JWTError, KeyError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def revoke_token(token: str, db: Session) -> None:
    """
    Records a token as revoked so it's rejected on every subsequent request,
    instead of remaining valid until its natural 30-day expiry. Called on sign-out.
    Stores a hash of the token, not the token itself.
    """
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return  # already invalid/expired — nothing to revoke
    token_hash = _token_hash(token)
    if db.query(RevokedToken).filter(RevokedToken.token_hash == token_hash).first():
        return
    expires_at = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
    db.add(RevokedToken(token_hash=token_hash, expires_at=expires_at))
    db.commit()


def _raise_if_revoked(token: str, db: Session) -> None:
    if db.query(RevokedToken).filter(RevokedToken.token_hash == _token_hash(token)).first():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")


def end_all_sessions(user: User) -> None:
    """Signs a user out everywhere: tokens issued before now stop working. The caller commits."""
    user.tokens_valid_after = int(time.time())


def _session_ended(token: str, user: User) -> bool:
    if not user.tokens_valid_after:
        return False
    claims = jwt.get_unverified_claims(token)  # the signature was already checked by decode_token
    # Tokens from before "iat" was added can only be dated from their expiry.
    issued_at = claims.get("iat", claims["exp"] - TOKEN_TTL_DAYS * 86400)
    return issued_at < user.tokens_valid_after


def get_current_user(
    creds: HTTPAuthorizationCredentials = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if not creds:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    _raise_if_revoked(creds.credentials, db)
    user_id = decode_token(creds.credentials)
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    if _session_ended(creds.credentials, user):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    if user.is_banned:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail="Your account has been banned. Please contact the admin for details.")
    if user.is_suspended:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail="You have been suspended. Please contact the admin for details.")
    return user


def get_current_token(creds: HTTPAuthorizationCredentials = Depends(_bearer)) -> str:
    if not creds:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    return creds.credentials


def get_optional_user(
    creds: HTTPAuthorizationCredentials = Depends(_bearer),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """Like get_current_user but returns None instead of raising 401 when unauthenticated."""
    if not creds:
        return None
    try:
        _raise_if_revoked(creds.credentials, db)
        user_id = decode_token(creds.credentials)
        user = db.query(User).filter(User.id == user_id).first()
        return None if user and _session_ended(creds.credentials, user) else user
    except HTTPException:
        return None
