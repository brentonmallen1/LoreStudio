import hashlib
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt

from ..config import settings

# bcrypt reads at most 72 bytes. Up to version 4 it dropped the rest silently; 5 refuses a
# longer password. Cutting it here keeps every hash made before working, and long passwords too.
BCRYPT_MAX_BYTES = 72

#: The shortest new password accepted (an account made before this keeps its own).
MIN_PASSWORD_LENGTH = 8


def _secret(password: str) -> bytes:
    return password.encode()[:BCRYPT_MAX_BYTES]


def hash_password(password: str) -> str:
    return bcrypt.hashpw(_secret(password), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(_secret(plain), hashed.encode())


def password_mark(password_hash: str) -> str:
    """A short fingerprint of the account's password hash, carried in its tokens: a new
    password changes it, so every token issued before stops working. It reveals nothing
    usable about the password (a hash of a salted hash, cut short)."""
    return hashlib.sha256(password_hash.encode()).hexdigest()[:16]


def create_access_token(subject: str, password_hash: str | None = None) -> str:
    expire = datetime.now(UTC) + timedelta(minutes=settings.access_token_expire_minutes)
    claims: dict = {"sub": subject, "exp": expire}
    if password_hash:
        claims["pwd"] = password_mark(password_hash)
    return jwt.encode(claims, settings.secret_key, algorithm="HS256")


def decode_claims(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.secret_key, algorithms=["HS256"])
    except jwt.InvalidTokenError:
        return None


def decode_token(token: str) -> str | None:
    claims = decode_claims(token)
    return claims.get("sub") if claims else None


def token_still_valid(claims: dict, password_hash: str) -> bool:
    """A token is spent once its account's password changes. One issued before tokens
    carried the mark has none, and stands until it expires (at most a week)."""
    mark = claims.get("pwd")
    return mark is None or mark == password_mark(password_hash)
