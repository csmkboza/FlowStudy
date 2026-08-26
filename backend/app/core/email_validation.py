from fastapi import HTTPException, status


def ensure_university_email(email: str) -> None:
    normalized_email = email.strip().lower()
    is_supported_domain = normalized_email.endswith((".ac.uk", "@bpp.com"))
    if not is_supported_domain:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use a university email ending in .ac.uk or @bpp.com.",
        )
