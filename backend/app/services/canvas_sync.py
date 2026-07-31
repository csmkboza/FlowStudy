from fastapi import HTTPException  # 1. Correct import
import httpx
from sqlalchemy.orm import Session
from app.models.user import User
from app.models.assignment import Assignment

async def fetch_canvas_assignments(user: User, db: Session):
    if not user.canvas_token:
        return
        
    url = "https://canvas.ljmu.ac.uk/api/v1/users/self/todo"
    
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(
                url,
                headers={"Authorization": f"Bearer {user.canvas_token}"}
            )
        response.raise_for_status() 
        
    except httpx.HTTPStatusError:
        raise HTTPException(status_code=400, detail="Invalid Canvas token")
    except httpx.RequestError:
        raise HTTPException(status_code=503, detail="Could not connect to Canvas")

    data = response.json()
    
    for item in data:
        assignment_data = item.get("assignment")
        if not assignment_data:
            continue
            
        canvas_id = assignment_data.get("id")
        
        existing = db.query(Assignment).filter(
            Assignment.user_id == user.id, 
            Assignment.canvas_id == canvas_id
        ).first()
        
        if existing:
            continue
            
        new_assignment = Assignment(
            user_id=user.id,
            canvas_id=canvas_id,
            title=assignment_data.get("name"),
            description=assignment_data.get("description", "Synced from Canvas"),
            module=f"Canvas Course {item.get('course_id')}",
            deadline=assignment_data.get("due_at")
        )
        db.add(new_assignment)
        
    db.commit()