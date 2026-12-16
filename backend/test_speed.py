import time
from app.database import SessionLocal
from app.services import llm, memory_service

db = SessionLocal()
for q in ["hey", "explain how sparse matrices are stored", "explain how sparse matrices are stored"]:
    t = time.perf_counter()
    r = memory_service.search_memories(db, 1, q, top_k=5)
    print(f"memory search '{q[:30]}': {time.perf_counter() - t:.2f}s ({len(r)} found)")

t = time.perf_counter()
first = None
n = 0
history = [{"role": "user", "content": "Hey, how's it going?"}]
for piece in llm.stream_chat("You are a friendly study buddy. Keep replies short.", history):
    if first is None:
        first = time.perf_counter() - t
        print(f"first word: {first:.2f}s")
    n += 1
print(f"full reply: {time.perf_counter() - t:.2f}s ({n} chunks)")
