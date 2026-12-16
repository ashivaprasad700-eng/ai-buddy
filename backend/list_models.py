from pathlib import Path
from google import genai

key = None
for line in Path(".env").read_text(encoding="utf-8").splitlines():
    if line.strip().startswith("GEMINI_API_KEY"):
        key = line.split("=", 1)[1].strip().strip('"').strip("'")

client = genai.Client(api_key=key)
for m in client.models.list():
    if "generateContent" in (getattr(m, "supported_actions", None) or []):
        print(m.name.replace("models/", ""))