from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session
from typing import Optional
import httpx
import urllib.parse

from app.db.database import get_db
from app.models.user import User
from app.api.deps import get_current_user
from app.core.security import MS_CLIENT_ID, MS_CLIENT_SECRET, MS_REDIRECT_URI
from app.services.microsoft_sync import fetch_calendar_events

router = APIRouter()

@router.get("/login")
def login_microsoft(current_user: User = Depends(get_current_user)):
    scopes = "offline_access User.Read Calendars.Read"
    state = str(current_user.id)
    url = (
        f"https://login.microsoftonline.com/common/oauth2/v2.0/authorize?"
        f"client_id={MS_CLIENT_ID}&response_type=code&redirect_uri={MS_REDIRECT_URI}"
        f"&response_mode=query&scope={urllib.parse.quote(scopes)}&state={state}"
    )
    return {"auth_url": url}

@router.get("/callback")
async def microsoft_callback(
    state: str, 
    db: Session = Depends(get_db), 
    code: Optional[str] = None, 
    error: Optional[str] = None, 
    error_description: Optional[str] = None
):
    if error:
        raise HTTPException(status_code=403, detail=f"Microsoft Auth Failed: {error_description}")

    if not code:
        raise HTTPException(status_code=400, detail="No authorization code received.")

    token_url = "https://login.microsoftonline.com/common/oauth2/v2.0/token"
    data = {
        "client_id": MS_CLIENT_ID,
        "scope": "offline_access User.Read Calendars.Read", 
        "code": code,
        "redirect_uri": MS_REDIRECT_URI,
        "grant_type": "authorization_code",
        "client_secret": MS_CLIENT_SECRET,
    }

    async with httpx.AsyncClient() as client:
        response = await client.post(token_url, data=data)
        if response.status_code != 200:
            raise HTTPException(status_code=400, detail="Failed to obtain access token from Microsoft.")
        token_data = response.json()

    access_token = token_data.get("access_token")
    refresh_token = token_data.get("refresh_token")

    user_id = int(state)
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    user.ms_access_token = access_token
    user.ms_refresh_token = refresh_token
    db.commit()

    return {"message": "Microsoft account linked successfully. Calendar access granted."}

@router.get("/calendar")
async def get_calendar(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    events = await fetch_calendar_events(current_user, db)
    return {"events": events}