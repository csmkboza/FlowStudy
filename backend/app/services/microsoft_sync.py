from fastapi import HTTPException
import httpx
from app.models.user import User
from sqlalchemy.orm import Session
from app.core.security import MS_CLIENT_ID, MS_CLIENT_SECRET
from datetime import datetime, timedelta, timezone

from datetime import datetime, timedelta, timezone
import httpx
from fastapi import HTTPException

async def fetch_calendar_events(user: User, db: Session):
    if not user.ms_access_token:
        raise HTTPException(status_code=400, detail="Microsoft account not connected.")
    
    now = datetime.now(timezone.utc)
    next_week = now + timedelta(days=7)
    start_time = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    end_time = next_week.strftime("%Y-%m-%dT%H:%M:%SZ")
    
    url = "https://graph.microsoft.com/v1.0/me/calendarView"
    
    params = {
        "startDateTime": start_time,
        "endDateTime": end_time,
        "$select": "subject,start,end,location",
        "$orderby": "start/dateTime"
    }
    
    async def make_request(token: str):
        headers = {"Authorization": f"Bearer {token}"}
        async with httpx.AsyncClient(timeout=15.0) as client:
            return await client.get(url, headers=headers, params=params)

    try:
        response = await make_request(user.ms_access_token)
        response.raise_for_status()
        
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 401 and user.ms_refresh_token:
            try:
                await refresh_microsoft_token(user, db)
                response = await make_request(user.ms_access_token)
                response.raise_for_status()
            except Exception:
                raise HTTPException(status_code=401, detail="Session expired. Please reconnect your Microsoft account.")
        else:
            raise HTTPException(status_code=400, detail="Failed to fetch calendar.")

    return response.json().get("value", [])

async def refresh_microsoft_token(user: User, db: Session):
    token_url = "https://login.microsoftonline.com/common/oauth2/v2.0/token"
    
    data = {
        "client_id": MS_CLIENT_ID,
        "client_secret": MS_CLIENT_SECRET,
        "refresh_token": user.ms_refresh_token,
        "grant_type": "refresh_token",
    }

    async with httpx.AsyncClient() as client:
        response = await client.post(token_url, data=data)
        response.raise_for_status()
        token_data = response.json()

    user.ms_access_token = token_data.get("access_token")

    if "refresh_token" in token_data:
        user.ms_refresh_token = token_data.get("refresh_token")

    db.commit()
    db.refresh(user)