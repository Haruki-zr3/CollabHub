from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, Field, HttpUrl, field_validator


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    googleIdToken: str = Field(min_length=1)
    userId: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9._-]+$")
    password: str = Field(min_length=8)
    branch: str
    year: int = Field(default=1, ge=1, le=8)
    entryNumber: str = ""


class LoginRequest(BaseModel):
    userId: str = Field(min_length=1, max_length=80)
    password: str


class ProblemCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str = Field(min_length=1)
    branch: str = Field(min_length=1)
    type: Literal["academic", "technical", "project", "research"] = "project"
    difficulty: Literal["beginner", "intermediate", "advanced"] = "intermediate"
    deadline: date
    collaboratorsNeeded: int = Field(default=1, ge=1, le=20)
    skills: list[str] = []
    tags: list[str] = []
    longDescription: str = ""

    @field_validator("title", "description", "branch")
    @classmethod
    def required_text_must_not_be_blank(cls, value: str):
        if not value.strip():
            raise ValueError("This field cannot be blank.")
        return value.strip()

class ProblemUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    longDescription: str | None = None
    branch: str | None = None
    type: Literal["academic", "technical", "project", "research"] | None = None
    difficulty: Literal["beginner", "intermediate", "advanced"] | None = None
    deadline: date | None = None
    collaboratorsNeeded: int | None = Field(default=None, ge=1, le=20)
    skills: list[str] | None = None
    tags: list[str] | None = None
    status: Literal["open", "in-progress", "solved"] | None = None


class CollaborationUpdate(BaseModel):
    status: Literal["active", "paused", "completed"]


class CollaborationJoinDecision(BaseModel):
    status: Literal["accepted", "declined"]


class CollaborationResourceCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    url: HttpUrl

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, value: str):
        if not value.strip():
            raise ValueError("Resource title cannot be blank.")
        return value.strip()


class TaskCreate(BaseModel):
    collaborationId: int
    title: str = Field(min_length=1, max_length=255)
    description: str = ""
    assigneeId: int | None = None
    priority: Literal["low", "medium", "high", "critical"] = "medium"
    status: Literal["todo", "in-progress", "review", "completed"] = "todo"
    dueDate: date

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, value: str):
        if not value.strip():
            raise ValueError("Task title cannot be blank.")
        return value.strip()


class TaskUpdate(BaseModel):
    status: Literal["todo", "in-progress", "review", "completed"]


class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    branch: str | None = None
    year: int | None = Field(default=None, ge=1, le=8)
    bio: str | None = None
    skills: list[str] | None = None
    interests: list[str] | None = None
    availability: str | None = None
    cgpa: float | None = Field(default=None, ge=0, le=10)
    github: str | None = None
    linkedin: str | None = None
    privacySettings: dict[str, bool] | None = None


def json_value(value: Any):
    return value
