import time
from google.genai import types
from app.config import settings
from app.services import llm

client = llm._get_gemini()
for model in settings.gemini_model_chain:
    cfg = dict(system_instruction="You are a friendly study buddy. Keep replies short.", temperature=0.9)
    tc = llm._thinking_config(model)
    if tc is not None:
        cfg["thinking_config"] = tc
    t = time.perf_counter()
    first = None
    try:
        for ch in client.models.generate_content_stream(
            model=model, contents="Hey, how's it going?", config=types.GenerateContentConfig(**cfg)
        ):
            if ch.text and first is None:
                first = time.perf_counter() - t
        total = time.perf_counter() - t
        print(f"{model}: first word {first if first is None else round(first, 2)}s, total {total:.2f}s")
    except Exception as e:
        print(f"{model}: FAILED {str(e)[:100]}")
