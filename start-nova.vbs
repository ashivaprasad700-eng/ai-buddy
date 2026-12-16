Set sh = CreateObject("WScript.Shell")
sh.Run "cmd /c cd /d C:\dev\ai-buddy\backend && venv\Scripts\python -m uvicorn app.main:app --port 8000", 0, False
sh.Run "cmd /c cd /d C:\dev\ai-buddy\frontend && npx vite --port 5173", 0, False
