"""FastAPI dependencies: who is calling, and which shop do they own?

The user id always comes from the verified token and the shop always comes from the database
row owned by that user. It is never taken from the request body, so one user cannot reach
another user's data by changing an id in the request.
"""
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .auth import AuthError, verify_token
from .database import get_db
from .models import Profile, Shop

bearer = HTTPBearer(auto_error=False)


def _profile_from_claims(db: Session, claims: dict) -> Profile:
    """Find the user's profile, or create it the first time they call the API."""
    profile = db.get(Profile, claims["sub"])
    meta = claims.get("user_metadata") or {}
    if profile is None:
        profile = Profile(
            id=claims["sub"],
            email=(claims.get("email") or "").lower(),
            full_name=(meta.get("full_name") or meta.get("name") or "")[:120],
        )
        db.add(profile)
        db.commit()
    elif claims.get("email") and profile.email != claims["email"].lower():
        profile.email = claims["email"].lower()  # user changed their email in Supabase
        db.commit()
    return profile


def get_optional_user(
    creds: HTTPAuthorizationCredentials = Depends(bearer), db: Session = Depends(get_db)
) -> Profile | None:
    if creds is None:
        return None
    try:
        return _profile_from_claims(db, verify_token(creds.credentials))
    except AuthError:
        return None


def get_current_user(
    creds: HTTPAuthorizationCredentials = Depends(bearer), db: Session = Depends(get_db)
) -> Profile:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in first")
    try:
        claims = verify_token(creds.credentials)
    except AuthError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc))
    return _profile_from_claims(db, claims)


def get_my_shop(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)) -> Shop:
    shop = db.query(Shop).filter(Shop.owner_id == user.id).first()
    if shop is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "You have not opened a shop yet")
    return shop
