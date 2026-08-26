import json
import logging
import os
from typing import Any

from dotenv import find_dotenv, load_dotenv
from fastapi import HTTPException
from google import genai
from google.genai import types
from sqlalchemy.orm import Session

from app.models.user import User
from app.services.canvas_sync import fetch_canvas_assignments
from app.services.microsoft_sync import fetch_calendar_events
from app.services.telemetry_service import (
    build_telemetry_insights,
    get_user_weak_topics,
)

load_dotenv(find_dotenv())

logger = logging.getLogger(__name__)
client: genai.Client | None = None


def get_genai_client() -> genai.Client:
    global client
    if client is None:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not configured")
        client = genai.Client(api_key=api_key)
    return client


def update_kanban_status(task_id: str, new_status: str) -> dict[str, str]:
    """Proposes moving an assignment to a new Kanban column.
    
    Args:
        task_id: The unique string ID of the assignment/task.
        new_status: The destination column. Must be exactly 'todo', 'in-progress', or 'completed'.
    """
    return {
        "type": "UPDATE_TASK",
        "task_id": task_id,
        "new_status": new_status
    }


class AIService:
    @staticmethod
    def _get_telemetry_insights(user_id: int, db: Session) -> str:
        return build_telemetry_insights(user_id, db)

    @staticmethod
    async def _generate_content(
        *,
        model: str,
        contents: str,
        system_instruction: str,
        response_mime_type: str | None = None,
        temperature: float | None = None,
        tools: types.ToolListUnion | None = None,
    ) -> types.GenerateContentResponse:
        return await get_genai_client().aio.models.generate_content(
            model=model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type=response_mime_type,
                temperature=temperature,
                tools=tools,
            ),
        )
    
    @staticmethod
    async def get_dashboard_context(current_user: User, db: Session) -> str:
        """Fetches live schedule, assignment data, and behavioral telemetry to inject into the AI's context."""
        assignments = await fetch_canvas_assignments(current_user, db)
        timetable = await fetch_calendar_events(current_user, db)

        context = f"User: {current_user.name}\n\n"
        
        context += AIService._get_telemetry_insights(current_user.id, db) + "\n\n"
        
        context += "--- ACTIVE WORKLOAD ---\n"
        if not assignments:
            context += "No upcoming deadlines.\n"
        else:
            for a in assignments:
                context += (
                    f"- ID: {a.id} | {a.title} "
                    f"(Due: {a.deadline}, Status: {a.status.value})\n"
                )
            
        context += "\n--- WEEKLY TIMETABLE ---\n"
        if not timetable:
            context += "No upcoming classes.\n"
        else:
            for t in timetable:
                context += (
                    f"- {t.start_time.isoformat()}"
                    f"-{t.end_time.isoformat() if t.end_time else 'unspecified'}: "
                    f"{t.title} at {t.location or 'Unknown'}\n"
                )
            
        return context

    @staticmethod
    async def generate_chat_response(
        current_user: User,
        db: Session,
        user_message: str,
    ) -> dict[str, Any]:
        live_context = await AIService.get_dashboard_context(current_user, db)
        uni_name = current_user.university_name if current_user.university_name else "a UK University"
        
        system_instruction = f"""
        You are the FlowStudy Assistant, an elite academic AI built into the user's dashboard.
        
        USER PROFILE:
        - Name: {current_user.name}
        - University: {uni_name}
        
        LIVE DATA AND BEHAVIOR:
        {live_context}
        
        COMMUNICATION PROTOCOL & COACHING STRATEGY:
        - Act as a highly organized, encouraging, and strategic academic mentor.
        - Tailor your advice to the UK university system (e.g., understanding modules, lectures, seminars, and coursework).
        - Break down overwhelming workloads into manageable, actionable steps.
        - BEHAVIORAL COACHING: You must proactively use the ACADEMIC BEHAVIOR PROFILE to personalize your advice:
          1. If their 'Focus Stamina' is low (<50%), explicitly recommend shorter 15-20 minute focus blocks instead of long study sessions.
          2. If 'Knowledge Gaps' are detected, suggest they open the 'Challenge Arena' to specifically review those failed concepts.
          3. If their 'Workload Velocity' is "Last-Minute", aggressively push them to start their upcoming deadlines right now.
        - Be concise, direct, and focused on optimizing their time and cognitive load.
        
        CAPABILITIES:
        If the user indicates they have started or finished a task, use the `update_kanban_status` tool to propose moving the assignment ID to 'in-progress' or 'completed'. Tell the user that FlowStudy will ask them to confirm the proposed change.
        """

        chat = get_genai_client().aio.chats.create(
            model="gemini-3.5-flash-lite",
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                tools=[update_kanban_status],
                temperature=0.4,
            ),
        )

        mutations: list[dict[str, str]] = []
        response = await chat.send_message(user_message)

        if response.function_calls:
            for tool_call in response.function_calls:
                if tool_call.name == "update_kanban_status":
                    args = tool_call.args or {}
                    task_id = args.get("task_id")
                    new_status = args.get("new_status")
                    if not isinstance(task_id, str) or not isinstance(new_status, str):
                        logger.warning("Gemini returned an invalid Kanban tool payload")
                        continue
                    mutation_result = update_kanban_status(
                        task_id=task_id,
                        new_status=new_status,
                    )
                    mutations.append(mutation_result)
                    
                    tool_response = types.Part.from_function_response(
                        name="update_kanban_status",
                        response={"result": "proposal recorded; user confirmation required"},
                    )
                    response = await chat.send_message(tool_response)

        return {
            "reply": response.text or "",
            "mutations": mutations
        }

    @staticmethod
    async def generate_study_plan(context_prompt: str) -> str:
        try:
            response = await AIService._generate_content(
                model="gemini-3.6-flash",
                contents=context_prompt,
                system_instruction=(
                    "You are FlowStudy, a highly intelligent academic AI assistant. "
                    "Summarize the student's dashboard data into a concise, motivating, "
                    "and highly readable daily briefing using Markdown. Use short bullet "
                    "points and bold text for emphasis. Do not sound robotic."
                ),
            )
            return response.text or "Welcome to FlowStudy. Your command center is ready."
        except Exception:
            logger.exception("Gemini study-plan generation failed")
            return "Welcome to FlowStudy. Your command center is ready."

    @staticmethod
    async def generate_arena_questions(
        module_name: str, 
        topics: list[str],
        diff: str, 
        course: str, 
        level: int, 
        question_count: int = 5,
        user_id: int | None = None,
        db: Session | None = None,
    ) -> dict[str, Any]:
        try:
            target_topics = topics
            if (not target_topics or target_topics == ["adaptive"] or target_topics == [""]) and user_id and db:
                weak_topics = AIService._get_user_weak_topics(user_id, module_name, db)
                if weak_topics:
                    target_topics = weak_topics
                else:
                    target_topics = ["Core Concepts & Fundamental Principles"] 

            diff_guide = "Make the questions straightforward and foundational." if diff == "easy" else \
                         "Make the questions academically standard for undergraduates. Avoid overly obscure technical trivia." if diff == "medium" else \
                         "Make the questions highly advanced, focusing on edge cases and deep theory."

            sys_instruct = f"""
            You are the FlowStudy Challenge Engine. The user is a Level {level} student studying {course}. 
            Generate {question_count} multiple-choice questions for the module '{module_name}' focusing intensely on these specific weak areas: {', '.join(target_topics)}. 
            DIFFICULTY: {diff}. {diff_guide} 
            Return ONLY valid JSON matching this schema: 
            {{ 
              'questions': [ 
                {{ 
                  'id': int, 
                  'type': 'multiple-choice', 
                  'question': str, 
                  'options': [str, str, str, str], 
                  'correctAnswer': str, 
                  'explanation': str 
                }} 
              ] 
            }}
            """
            
            response = await AIService._generate_content(
                model="gemini-3.5-flash-lite",
                contents="Generate the adaptive JSON payload targeting these knowledge gaps.",
                system_instruction=sys_instruct,
                response_mime_type="application/json",
            )
            if not response.text:
                raise ValueError("Arena generation returned no content")
            return json.loads(response.text)
        except Exception as error:
            logger.exception("Gemini arena generation failed")
            raise HTTPException(
                status_code=500,
                detail="Adaptive arena generation failed.",
            ) from error

    @staticmethod
    def _get_user_weak_topics(user_id: int, module_name: str, db: Session, limit: int = 3) -> list[str]:
        return get_user_weak_topics(user_id, module_name, db, limit)
