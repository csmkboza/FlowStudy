from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.assignment import Assignment
from app.models.user import User
from app.schemas import assignment as asg
from app.services.canvas_sync import fetch_canvas_assignments

router = APIRouter()


@router.get("/", response_model=list[asg.AssignmentResponse])
def read_root(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(Assignment).filter(Assignment.user_id == current_user.id).all()


@router.get("/{assignment_id}", response_model=asg.AssignmentResponse)
def read_assignment(
    assignment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    assignment = (
        db.query(Assignment)
        .filter(
            Assignment.id == assignment_id,
            Assignment.user_id == current_user.id,
        )
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    return assignment


@router.post("/", response_model=asg.AssignmentResponse, status_code=status.HTTP_201_CREATED)
def create_assignment(
    assignment_in: asg.AssignmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    new_assignment = Assignment(**assignment_in.model_dump(), user_id=current_user.id)
    db.add(new_assignment)
    db.commit()
    db.refresh(new_assignment)
    return new_assignment


@router.patch("/{assignment_id}", response_model=asg.AssignmentResponse)
def update_assignment(
    assignment_id: int,
    assignment_in: asg.AssignmentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    assignment = (
        db.query(Assignment)
        .filter(
            Assignment.id == assignment_id,
            Assignment.user_id == current_user.id,
        )
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")

    for key, value in assignment_in.model_dump(exclude_unset=True).items():
        setattr(assignment, key, value)

    db.commit()
    db.refresh(assignment)
    return assignment


@router.delete("/{assignment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_assignment(
    assignment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    assignment = (
        db.query(Assignment)
        .filter(
            Assignment.id == assignment_id,
            Assignment.user_id == current_user.id,
        )
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    db.delete(assignment)
    db.commit()


@router.post("/sync-canvas", status_code=status.HTTP_200_OK)
async def sync_canvas_assignments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await fetch_canvas_assignments(current_user, db)
    return {"message": "Canvas assignments synced successfully"}
