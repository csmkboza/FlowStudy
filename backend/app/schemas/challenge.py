from pydantic import BaseModel
from typing import List

class ChallengeRequest(BaseModel):
    module_name: str
    topics: List[str]
    question_count: int = 5
    difficulty: str = "medium"

class QuestionOption(BaseModel):
    id: int
    type: str = "multiple_choice"
    question: str
    options: List[str]
    correctAnswer: str
    explanation: str

class ChallengeResponse(BaseModel):
    questions: List[QuestionOption]