from google.genai import types
from app.services import llm
try:
    llm._get_gemini().models.generate_content(model="gemini-2.5-flash", contents="hi")
    print("OK, quota is back")
except Exception as e:
    print(str(e)[:900])
