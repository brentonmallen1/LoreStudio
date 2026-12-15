from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.user import User
from ..schemas.user import UserOut, UserSelfUpdate
from . import rate_limit
from .dependencies import get_current_user
from .utils import MIN_PASSWORD_LENGTH, create_access_token, hash_password, verify_password

router = APIRouter()


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH)


def _address(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    address = _address(request)
    wait = rate_limit.wait_seconds(body.username, address)
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many wrong passwords. Try again in a few minutes.",
            headers={"Retry-After": str(wait)},
        )
    user = db.query(User).filter(User.username == body.username).first()
    if not user or not verify_password(body.password, user.password_hash):
        rate_limit.failed(body.username, address)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    rate_limit.succeeded(body.username, address)
    return TokenResponse(access_token=create_access_token(str(user.id), user.password_hash))


@router.post("/password", response_model=TokenResponse)
def change_password(
    body: PasswordChange, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """A new password for your own account. Every other window and device signed in to it is
    signed out; this one gets a new token and stays."""
    if not verify_password(body.current_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="The current password is not right")
    current_user.password_hash = hash_password(body.new_password)
    db.add(current_user)
    db.commit()
    return TokenResponse(access_token=create_access_token(str(current_user.id), current_user.password_hash))


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)


@router.patch("/me", response_model=UserOut)
def update_me(body: UserSelfUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Display name and per-user settings (UI mode, preferences). Settings merge one level deep."""
    if body.display_name is not None:
        current_user.display_name = body.display_name.strip() or current_user.display_name
    if body.settings is not None:
        merged = dict(current_user.settings or {})
        for key, value in body.settings.items():
            if isinstance(value, dict) and isinstance(merged.get(key), dict):
                merged[key] = {**merged[key], **value}
            else:
                merged[key] = value
        current_user.settings = merged
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return UserOut.model_validate(current_user)
