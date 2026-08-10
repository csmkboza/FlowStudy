from pydantic import AliasChoices, BaseModel, Field
from typing import List

class ChallengeRequest(BaseModel):
    module_name: str
    topics: List[str]
    question_count: int = 5
    difficulty: str = "medium"
    course: str = "General Studies"
    level: int = 1

class QuestionOption(BaseModel):
    id: int
    type: str = "multiple_choice"
    question: str
    options: List[str]
    correctAnswer: str = Field(
        validation_alias=AliasChoices("correctAnswer", "correct_answer", "answer", "correct_option")
    )
    explanation: str

class ChallengeResponse(BaseModel):
    questions: List[QuestionOption]