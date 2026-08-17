import json
import os
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv, find_dotenv
from fastapi import HTTPException
from google import genai
from google.genai import types
from sqlalchemy.orm import Session

from app.models.assignment import Assignment
from app.models.telemetry import TelemetryEvent
from app.services.ics_parser import ICSParserService

load_dotenv(find_dotenv())

client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

def update_kanban_status(task_id: str, new_status: str) -> dict:
    """Moves an assignment to a new column on the Kanban board.
    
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
        """Synthesizes raw telemetry into a behavioral profile for the AI."""
        cutoff = datetime.now(timezone.utc) - timedelta(days=14)
        events = db.query(TelemetryEvent).filter(
            TelemetryEvent.user_id == user_id,
            TelemetryEvent.timestamp >= cutoff
        ).all()

        if not events:
            return "--- ACADEMIC BEHAVIOR PROFILE ---\nNo telemetry data available yet."

        completed_sessions = 0
        aborted_sessions = 0
        failed_topics = {}
        completion_days = []

        for event in events:
            data = event.event_data or {}
            
            if event.event_type == "session_completed":
                completed_sessions += 1
            elif event.event_type == "session_aborted":
                aborted_sessions += 1
                
            elif event.event_type == "question_answered":
                if not data.get("is_correct", True):
                    topic = data.get("concept") or data.get("module") or "Unknown"
                    failed_topics[topic] = failed_topics.get(topic, 0) + 1
                    
            elif event.event_type == "task_completed":
                days = data.get("days_until_deadline")
                if days is not None:
                    completion_days.append(int(days))

        insights = "--- ACADEMIC BEHAVIOR PROFILE (Last 14 Days) ---\n"
        
        total_sessions = completed_sessions + aborted_sessions
        if total_sessions > 0:
            completion_rate = int((completed_sessions / total_sessions) * 100)
            insights += f"- Focus Stamina: {completion_rate}% session completion rate ({completed_sessions}/{total_sessions} focus blocks finished without breaking).\n"
        else:
            insights += "- Focus Stamina: No focus blocks recorded recently.\n"

        if failed_topics:
            top_failed = sorted(failed_topics.items(), key=lambda x: x[1], reverse=True)[:3]
            gap_str = ", ".join([f"'{k}' ({v} mistakes)" for k, v in top_failed])
            insights += f"- Knowledge Gaps: Frequently struggles with {gap_str} in the Challenge Arena.\n"
        else:
            insights += "- Knowledge Gaps: Insufficient challenge data to determine weaknesses.\n"

        if completion_days:
            avg_days = sum(completion_days) / len(completion_days)
            if avg_days > 1:
                velocity = f"Highly Proactive (completes tasks ~{avg_days:.1f} days early)."
            elif avg_days >= 0:
                velocity = "On-Time (completes tasks on the exact deadline)."
            else:
                velocity = "Last-Minute / Overdue (finishes tasks after deadlines pass)."
            insights += f"- Workload Velocity: {velocity}\n"
        else:
            insights += "- Workload Velocity: No completed assignments tracked yet.\n"

        return insights

    @staticmethod
    async def _generate_content(
        *,
        model: str,
        contents: str,
        system_instruction: str,
        response_mime_type: str | None = None,
        temperature: float | None = None,
        tools: list | None = None,
    ):
        config_kwargs = {
            "system_instruction": system_instruction,
        }

        if response_mime_type:
            config_kwargs["response_mime_type"] = response_mime_type
        if temperature is not None:
            config_kwargs["temperature"] = temperature
        if tools:
            config_kwargs["tools"] = tools

        return await client.aio.models.generate_content(
            model=model,
            contents=contents,
            config=types.GenerateContentConfig(**config_kwargs),
        )
    
    @staticmethod
    async def get_dashboard_context(current_user, db: Session) -> str:
        """Fetches live schedule, assignment data, and behavioral telemetry to inject into the AI's context."""
        assignments = db.query(Assignment).filter(Assignment.user_id == current_user.id).all()
        timetable = []
        
        if current_user.canvas_ics_url:
            raw_canvas = await ICSParserService.fetch_ics_data(current_user.canvas_ics_url)
            assignments = ICSParserService.parse_canvas_assignments(raw_canvas)
            
        if current_user.timetable_ics_url:
            raw_timetable = await ICSParserService.fetch_ics_data(current_user.timetable_ics_url)
            timetable = ICSParserService.parse_timetable_events(raw_timetable)

        context = f"User: {current_user.name}\n\n"
        
        context += AIService._get_telemetry_insights(current_user.id, db) + "\n\n"
        
        context += "--- ACTIVE WORKLOAD ---\n"
        if not assignments:
            context += "No upcoming deadlines.\n"
        else:
            for a in assignments:
                context += f"- ID: {a.id} | {a.title} (Due: {a.deadline}, Status: {a.status})\n"
            
        context += "\n--- WEEKLY TIMETABLE ---\n"
        if not timetable:
            context += "No upcoming classes.\n"
        else:
            for t in timetable:
                context += f"- {t['day']} {t['startTime']}-{t['endTime']}: {t['title']} ({t['type']} at {t['location']})\n"
            
        return context

    @staticmethod
    async def generate_chat_response(current_user, db: Session, user_message: str) -> dict:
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
        If the user indicates they have started or finished a task, use the `update_kanban_status` tool to move the assignment ID to 'in-progress' or 'completed'.
        """

        chat = client.aio.chats.create(
            model="gemini-3.5-flash-lite",
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                tools=[update_kanban_status],
                temperature=0.4,
            ),
        )

        mutations = []
        response = await chat.send_message(user_message)

        if response.function_calls:
            for tool_call in response.function_calls:
                if tool_call.name == "update_kanban_status":
                    args = tool_call.args
                    mutation_result = update_kanban_status(
                        task_id=args["task_id"], 
                        new_status=args["new_status"]
                    )
                    mutations.append(mutation_result)
                    
                    tool_response = types.Part.from_function_response(
                        name="update_kanban_status",
                        response={"result": "success"},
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
            return response.text
        except Exception as e:
            print(f"Gemini AI Error: {e}")
            return "Welcome to FlowStudy. Your command center is ready."

    @staticmethod
    async def generate_arena_questions(
        module_name: str, 
        topics: list, 
        diff: str, 
        course: str, 
        level: int, 
        question_count=5, 
        user_id: int = None, 
        db: Session = None
    ) -> dict:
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
            
            response = client.models.generate_content(
                model="gemini-3.5-flash-lite", 
                contents="Generate the adaptive JSON payload targeting these knowledge gaps.",
                config={
                    "system_instruction": sys_instruct,
                    "response_mime_type": "application/json"
                }
            )
            return json.loads(response.text)
        except Exception as e:
            print(f"Arena Error: {e}")
            raise HTTPException(status_code=500, detail="Adaptive arena generation failed.")

    @staticmethod
    def _get_user_weak_topics(user_id: int, module_name: str, db: Session, limit: int = 3) -> list[str]:
        """Queries telemetry to find the user's most frequently failed concepts for a module."""
        cutoff = datetime.now(timezone.utc) - timedelta(days=30) 
        events = db.query(TelemetryEvent).filter(
            TelemetryEvent.user_id == user_id,
            TelemetryEvent.event_type == "question_answered",
            TelemetryEvent.timestamp >= cutoff
        ).all()

        failed_counts = {}
        for event in events:
            data = event.event_data or {}
            if data.get("module", "").lower() == module_name.lower() and not data.get("is_correct", True):
                topic = data.get("concept") or data.get("topic")
                if topic:
                    failed_counts[topic] = failed_counts.get(topic, 0) + 1

        sorted_weaknesses = sorted(failed_counts.items(), key=lambda x: x[1], reverse=True)
        return [topic for topic, count in sorted_weaknesses[:limit]]