from pydantic import BaseModel, EmailStr

class UserBase(BaseModel):
    name: str | None = None
    email: EmailStr

class UserCreate(UserBase):
    password: str

class UserResponse(UserBase):
    id: int
    name: str | None = None
    is_active: bool
    level: int
    xp: int
    theme: str
    course: str | None = None
    university_name: str | None = None

    class Config:
        from_attributes = True

class UserUpdateToken(BaseModel):
    canvas_token: str

class VerifyRegistration(BaseModel):
    name: str
    email: str
    password: str
    code: str