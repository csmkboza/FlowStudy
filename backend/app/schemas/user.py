from pydantic import BaseModel, EmailStr

class UserBase(BaseModel):
    email: EmailStr

class UserCreate(UserBase):
    password: str

class UserResponse(UserBase):
    id: int
    is_active: bool
    level: int
    xp: int
    theme: str

    class Config:
        from_attributes = True

class UserUpdateToken(BaseModel):
    canvas_token: str

class VerifyRegistration(BaseModel):
    name: str
    email: str
    password: str
    code: str