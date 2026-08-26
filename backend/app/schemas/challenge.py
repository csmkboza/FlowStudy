from enum import StrEnum
from uuid import UUID

from pydantic import AliasChoices, BaseModel, Field, field_validator, model_validator


class ChallengeDifficulty(StrEnum):
    EASY = "easy"
    MEDIUM = "medium"
    HARD = "hard"


class ChallengeRequest(BaseModel):
    module_name: str = Field(min_length=1, max_length=120)
    topics: list[str] = Field(min_length=1, max_length=8)
    question_count: int = Field(default=5, ge=5, le=5)
    difficulty: ChallengeDifficulty = ChallengeDifficulty.MEDIUM

    @field_validator("module_name")
    @classmethod
    def normalize_module_name(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Module name cannot be blank")
        return normalized

    @field_validator("topics")
    @classmethod
    def normalize_topics(cls, topics: list[str]) -> list[str]:
        normalized = [topic.strip() for topic in topics if topic.strip()]
        if not normalized:
            raise ValueError("At least one topic is required")
        if any(len(topic) > 80 for topic in normalized):
            raise ValueError("Topics must be at most 80 characters")
        return normalized


class GeneratedQuestion(BaseModel):
    id: int
    type: str = "multiple-choice"
    question: str = Field(min_length=1, max_length=1000)
    options: list[str] = Field(min_length=4, max_length=4)
    correct_answer: str = Field(
        validation_alias=AliasChoices(
            "correctAnswer", "correct_answer", "answer", "correct_option"
        )
    )
    explanation: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def validate_options(self) -> "GeneratedQuestion":
        self.options = [option.strip() for option in self.options]
        self.correct_answer = self.correct_answer.strip()
        if any(not option or len(option) > 500 for option in self.options):
            raise ValueError("Question options must contain 1 to 500 characters")
        if len(set(self.options)) != len(self.options):
            raise ValueError("Question options must be unique")
        if self.correct_answer not in self.options:
            raise ValueError("The correct answer must be one of the options")
        return self


class PublicQuestion(BaseModel):
    question_index: int
    id: int
    type: str
    question: str
    options: list[str]


class ChallengeStartResponse(BaseModel):
    attempt_id: UUID
    questions: list[PublicQuestion]
    remaining_attempts: int


class ChallengeAnswerRequest(BaseModel):
    question_index: int = Field(ge=0, le=4)
    answer: str = Field(min_length=1, max_length=500)
    time_taken_seconds: int = Field(ge=0, le=120)


class ChallengeAnswerResponse(BaseModel):
    is_correct: bool
    correct_answer: str
    explanation: str
    xp_for_answer: int
    challenge_completed: bool
    total_xp_awarded: int
    correct_count: int
    level: int
    xp: int
    title: str
