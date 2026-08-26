from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class UserBase(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, max_length=100)
    email: EmailStr = Field(max_length=254)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).lower()


class UserCreate(UserBase):
    name: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=12, max_length=72)


class RegistrationRequested(BaseModel):
    message: str
    registration_id: UUID


class UserResponse(UserBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str | None = None
    is_active: bool
    level: int
    xp: int
    theme: str
    course: str | None = None
    university_name: str | None = None


class UserUpdateToken(BaseModel):
    canvas_token: str


class VerifyRegistration(BaseModel):
    registration_id: UUID
    code: str = Field(pattern=r"^\d{6}$")
