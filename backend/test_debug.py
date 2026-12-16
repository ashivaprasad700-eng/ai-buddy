from app.services import llm
from app.services.memory_extractor import _parse_json

print("1. Testing Gemini generation...")
try:
    reply = llm.generate("You are a test bot.", "Say hello in 3 words.", temperature=0.1)
    print("   OK:", reply[:80])
except Exception as e:
    print("   FAILED:", e)

print("\n2. Testing Gemini embedding...")
try:
    emb = llm.embed_text("hello world")
    print("   OK, length:", len(emb))
except Exception as e:
    print("   FAILED:", e)

print("\n3. Testing JSON parser...")
test = '{"memories": [{"text": "test", "category": "event", "importance": 5}], "traits": []}'
result = _parse_json(test)
print("   OK:", result is not None)

print("\n4. Testing memory save...")
from app.database import SessionLocal
from app.services import memory_service
try:
    with SessionLocal() as db:
        m = memory_service.save_memory(db, 1, "User loves cricket", category="preference", importance=7)
        print("   OK, memory id:", m.id)
except Exception as e:
    print("   FAILED:", e)