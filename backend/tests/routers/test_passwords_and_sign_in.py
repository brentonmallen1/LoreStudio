"""Changing a password, an admin setting one, and signing in: with real tokens, since the
shared `client` fixture skips authentication and these are about authentication."""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth import rate_limit
from app.auth.utils import create_access_token, hash_password
from app.database import get_db
from app.main import app
from app.models.user import User


@pytest.fixture
def api(db_session: Session):
    """The app with only the database swapped: tokens are checked as in production."""
    app.dependency_overrides[get_db] = lambda: db_session
    rate_limit.reset()
    yield TestClient(app)
    app.dependency_overrides.clear()
    rate_limit.reset()


def _user(db: Session, name: str, password: str, *, admin: bool = False) -> User:
    user = User(
        id=str(uuid.uuid4()),
        username=name,
        password_hash=hash_password(password),
        display_name=name.title(),
        is_admin=admin,
        settings={},
    )
    db.add(user)
    db.commit()
    return user


def _sign_in(api: TestClient, name: str, password: str) -> str:
    res = api.post("/api/auth/login", json={"username": name, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def _as(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_a_changed_password_signs_in_and_the_old_one_does_not(api: TestClient, db_session: Session):
    _user(db_session, "keeper", "old-password")
    token = _sign_in(api, "keeper", "old-password")

    res = api.post(
        "/api/auth/password",
        json={"current_password": "old-password", "new_password": "a-new-password"},
        headers=_as(token),
    )

    assert res.status_code == 204, res.text
    assert api.post("/api/auth/login", json={"username": "keeper", "password": "old-password"}).status_code == 401
    fresh = _sign_in(api, "keeper", "a-new-password")
    assert api.get("/api/auth/me", headers=_as(fresh)).status_code == 200


def test_changing_the_password_spends_every_token_issued_before(api: TestClient, db_session: Session):
    _user(db_session, "keeper", "old-password")
    elsewhere = _sign_in(api, "keeper", "old-password")
    here = _sign_in(api, "keeper", "old-password")

    api.post(
        "/api/auth/password",
        json={"current_password": "old-password", "new_password": "a-new-password"},
        headers=_as(here),
    )

    assert api.get("/api/auth/me", headers=_as(elsewhere)).status_code == 401
    assert api.get("/api/auth/me", headers=_as(here)).status_code == 401


@pytest.mark.parametrize(
    ("current", "new", "status"),
    [("wrong-password", "a-new-password", 400), ("old-password", "short", 422)],
)
def test_a_password_is_not_changed_without_the_current_one_or_to_a_short_one(
    api: TestClient, db_session: Session, current, new, status
):
    _user(db_session, "keeper", "old-password")
    token = _sign_in(api, "keeper", "old-password")

    res = api.post("/api/auth/password", json={"current_password": current, "new_password": new}, headers=_as(token))

    assert res.status_code == status
    _sign_in(api, "keeper", "old-password")


def test_a_token_from_before_passwords_were_checked_still_works_until_it_expires(api: TestClient, db_session: Session):
    user = _user(db_session, "keeper", "old-password")
    # A token issued by an earlier version carries no password fingerprint.
    import jwt

    from app.config import settings

    claims = jwt.decode(create_access_token(user.id), settings.secret_key, algorithms=["HS256"])
    claims.pop("pwd", None)
    legacy = jwt.encode(claims, settings.secret_key, algorithm="HS256")

    assert api.get("/api/auth/me", headers=_as(legacy)).status_code == 200


def test_an_admin_sets_another_accounts_password(api: TestClient, db_session: Session):
    _user(db_session, "admin", "admin-password", admin=True)
    writer = _user(db_session, "writer", "forgotten-one")
    admin = _sign_in(api, "admin", "admin-password")
    theirs = _sign_in(api, "writer", "forgotten-one")

    res = api.put(f"/api/users/{writer.id}/password", json={"new_password": "start-again"}, headers=_as(admin))

    assert res.status_code == 204, res.text
    _sign_in(api, "writer", "start-again")
    assert api.get("/api/auth/me", headers=_as(theirs)).status_code == 401


def test_only_an_admin_sets_another_accounts_password(api: TestClient, db_session: Session):
    _user(db_session, "writer", "my-password")
    other = _user(db_session, "other", "their-password")
    token = _sign_in(api, "writer", "my-password")

    res = api.put(f"/api/users/{other.id}/password", json={"new_password": "taken-over"}, headers=_as(token))

    assert res.status_code == 403
    _sign_in(api, "other", "their-password")


def test_repeated_wrong_passwords_are_slowed_down(api: TestClient, db_session: Session):
    _user(db_session, "keeper", "right-password")
    for _ in range(rate_limit.MAX_FAILURES):
        assert api.post("/api/auth/login", json={"username": "keeper", "password": "guess"}).status_code == 401

    refused = api.post("/api/auth/login", json={"username": "keeper", "password": "right-password"})

    assert refused.status_code == 429
    assert int(refused.headers["retry-after"]) > 0


def test_signing_in_clears_the_count_of_wrong_passwords(api: TestClient, db_session: Session):
    _user(db_session, "keeper", "right-password")
    for _ in range(rate_limit.MAX_FAILURES - 1):
        api.post("/api/auth/login", json={"username": "keeper", "password": "guess"})
    _sign_in(api, "keeper", "right-password")

    for _ in range(rate_limit.MAX_FAILURES - 1):
        assert api.post("/api/auth/login", json={"username": "keeper", "password": "guess"}).status_code == 401
