import time
from app.services import llm

t = time.perf_counter()
try:
    msgs = [{"role": "user", "content": "Hey, how's it going?"}]
    for i, p in enumerate(llm._ollama_stream("You are a friendly study buddy. Keep replies short.", msgs, 0.9)):
        if i == 0:
            print(f"first word: {time.perf_counter() - t:.2f}s")
        print(p, end="", flush=True)
    print(f"\ndone: {time.perf_counter() - t:.2f}s")
except Exception as e:
    print("OLLAMA FAILED:", type(e).__name__, e)
