import os
from google import genai
from dotenv import load_dotenv, find_dotenv

load_dotenv(find_dotenv())

# The new SDK automatically picks up GEMINI_API_KEY from the environment
client = genai.Client()

async def generate_study_plan(context_prompt: str) -> str:
    try:
        # We use client.aio for the async interface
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
        # We remind the AI of the original triage context, then pass the user's new question
        full_prompt = f"Original Schedule Context:\n{current_context}\n\nUser Question: {user_message}"
        
        response = await client.aio.models.generate_content(
            model='gemini-3.6-flash',
            contents=full_prompt
        )
        return response.text
    except Exception as e:
        print(f"Gemini Chat Error: {e}")
        return "Sorry, I lost my connection to the neural network."