from fastapi import HTTPException, status


def ensure_university_email(email: str) -> None:
    normalized_email = email.strip()
    if not normalized_email.lower().endswith(".ac.uk"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email must end in .ac.uk.",
        )