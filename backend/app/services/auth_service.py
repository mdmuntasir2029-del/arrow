import hashlib
import os
from datetime import datetime, timedelta, timezone
from typing import Optional
from passlib.context import CryptContext
from jose import JWTError, jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models import User, RevokedToken

SECRET_KEY = os.getenv("SECRET_KEY", "arrow-secret-key-change-in-production")
ALGORITHM  = "HS256"
TOKEN_TTL_DAYS = 30

_pwd = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
_bearer = HTTPBearer(auto_error=False)


def hash_password(plain: str) -> str:
    return _pwd.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    return _pwd.verify(plain, hashed)


def create_token(user_id: int) -> str:
    expire = datetime.now(timezone.utc) + timedelta(days=TOKEN_TTL_DAYS)
    return jwt.encode({"sub": str(user_id), "exp": expire}, SECRET_KEY, algorithm=ALGORITHM)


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
        return db.query(User).filter(User.id == user_id).first()
    except HTTPException:
        return None
