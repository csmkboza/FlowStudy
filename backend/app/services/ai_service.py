import json
import os

from dotenv import load_dotenv, find_dotenv
from fastapi import HTTPException
from google import genai
from google.genai import types

from app.models.assignment import Assignment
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
    async def get_dashboard_context(current_user, db) -> str:
        """Fetches live schedule and assignment data to inject into the AI's context."""
        assignments = db.query(Assignment).filter(Assignment.user_id == current_user.id).all()
        timetable = []
        
        if current_user.canvas_ics_url:
            raw_canvas = await ICSParserService.fetch_ics_data(current_user.canvas_ics_url)
            assignments = ICSParserService.parse_canvas_assignments(raw_canvas)
            
        if current_user.timetable_ics_url:
            raw_timetable = await ICSParserService.fetch_ics_data(current_user.timetable_ics_url)
            timetable = ICSParserService.parse_timetable_events(raw_timetable)

        context = f"User: {current_user.name}\n\n--- ACTIVE WORKLOAD ---\n"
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
    async def generate_chat_response(current_user, db, user_message: str) -> dict:
        live_context = await AIService.get_dashboard_context(current_user, db)
        uni_name = current_user.university_name if current_user.university_name else "a UK University"
        
        system_instruction = f"""
        You are the FlowStudy Assistant, an elite academic AI built into the user's dashboard.
        
        USER PROFILE:
        - Name: {current_user.name}
        - University: {uni_name}
        
        COMMUNICATION PROTOCOL:
        - Act as a highly organized, encouraging, and strategic academic mentor.
        - Tailor your advice to the UK university system (e.g., understanding modules, lectures, seminars, and coursework).
        - Break down overwhelming workloads into manageable, actionable steps.
        - Be concise, direct, and focused on helping the student optimize their time and cognitive load.
        
        LIVE DATA:
        {live_context}
        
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
    async def generate_arena_questions(module_name: str, topics: list, diff: str, course: str, level: int, question_count=5) -> dict:
        try:
            diff_guide = "Make the questions straightforward and foundational." if diff == "easy" else \
                         "Make the questions academically standard for undergraduates. Avoid overly obscure technical trivia." if diff == "medium" else \
                         "Make the questions highly advanced, focusing on edge cases and deep theory."

            sys_instruct = f"You are the FlowStudy Challenge Engine. The user is a Level {level} student studying {course}. Generate {question_count} multiple-choice questions for the module '{module_name}' focusing on {', '.join(topics)}. DIFFICULTY: {diff}. {diff_guide} Return ONLY valid JSON matching this schema: {{ 'questions': [ {{ 'id': int, 'type': 'multiple-choice', 'question': str, 'options': [str, str, str, str], 'correctAnswer': str, 'explanation': str }} ] }}"
            
            response = client.models.generate_content(
                model="gemini-3.5-flash-lite", 
                contents="Generate the JSON payload.",
                config={
                    "system_instruction": sys_instruct,
                    "response_mime_type": "application/json"
                }
            )
            import json
            return json.loads(response.text)
        except Exception as e:
            print(f"Arena Error: {e}")
            raise HTTPException(status_code=500, detail="Arena generation failed.")