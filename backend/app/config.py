from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent  # .../backend


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        extra="ignore",
    )

    # Security
    secret_key: str
    access_token_expire_minutes: int = 10080  # 7 days
    jwt_algorithm: str = "HS256"

    # LLM
    llm_provider: str = "gemini"  # "gemini" or "ollama"
    chat_provider: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"  # used only if GEMINI_MODELS is empty
    gemini_models: str = ""  # comma-separated fallback chain, best first
    gemini_embed_model: str = "gemini-embedding-001"
    gemini_embed_dims: int = 768  # keep fixed, saved memories use this size
    ollama_fallback: bool = False  # if every Gemini model fails, try local Ollama
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2"
    ollama_embed_model: str = "nomic-embed-text"

    # App
    database_url: str = f"sqlite:///{(BASE_DIR / 'data' / 'nova.db').as_posix()}"
    frontend_origins: str = "http://localhost:5173"

    @property
    def origins_list(self) -> list[str]:
        return [o.strip() for o in self.frontend_origins.split(",") if o.strip()]

    @property
    def gemini_model_chain(self) -> list[str]:
        names = [m.strip() for m in self.gemini_models.split(",") if m.strip()]
        if not names:
            names = [self.gemini_model]
        seen, chain = set(), []
        for n in names:
            if n not in seen:
                seen.add(n)
                chain.append(n)
        return chain


settings = Settings()