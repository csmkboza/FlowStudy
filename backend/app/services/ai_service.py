import os
from google import genai
from dotenv import load_dotenv, find_dotenv

load_dotenv(find_dotenv())

client = genai.Client()

async def generate_study_plan(context_prompt: str) -> str:
    try:
        response = await client.aio.models.generate_content(
            model='gemini-3.6-flash', 
            contents=context_prompt
        )
        return response.text
    except Exception as e:
        print(f"Gemini AI Error: {e}")
        return "AI Triage is currently offline. Showing raw data."

async def chat_with_ai(user_message: str, current_context: str) -> str:
    try:
        full_prompt = f"Original Schedule Context:\n{current_context}\n\nUser Question: {user_message}"
        
        response = await client.aio.models.generate_content(
            model='gemini-3.6-flash',
            contents=full_prompt
        )
        return response.text
    except Exception as e:
        print(f"Gemini Chat Error: {repr(e)}")
        return "Sorry, I lost my connection to the neural network."