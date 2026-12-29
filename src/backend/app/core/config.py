from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    database_url: str = "sqlite:///./atomica.db"
    secret_key: str = "dev-only-change-me-dev-only-change-me"
    session_days: int = 7
    cookie_secure: bool = False
    cookie_samesite: str = "lax"
    allowed_origins: str = ""
    trust_proxy: bool = False

    llm_provider: str = "mock"  # mock | openai
    llm_base_url: str = ""  # tunnel root, .../v1, or full .../v1/chat/completions (normalized)
    llm_api_key: str = ""
    llm_model: str = ""
    llm_timeout_s: float = 45.0  # T4 cold/slow; frontend send timeout is 60s
    llm_max_tokens: int = 350
    # Shared secret for POST /v1/ai/llm-endpoint (Kaggle tunnel auto-update).
    # Empty = endpoint disabled. Backend env only; never frontend/chat.
    llm_endpoint_update_token: str = ""

    rate_limit_auth_per_min: int = 10
    # Brevo transactional email (backend-only; never expose to frontend)
    brevo_api_key: str = ""
    brevo_sender_email: str = ""
    brevo_sender_name: str = "Atomica"
    frontend_url: str = ""
    app_base_url: str = ""
    email_token_ttl_hours: int = 24
    password_reset_ttl_hours: int = 1
    email_resend_cooldown_seconds: int = 60

    @property
    def origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def sqlalchemy_url(self) -> str:
        url = self.database_url
        if url.startswith("postgres://"):
            url = "postgresql://" + url[len("postgres://"):]
        if url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url[len("postgresql://"):]
        return url

    @property
    def public_frontend_url(self) -> str:
        url = (self.frontend_url or self.app_base_url or (self.origins[0] if self.origins else "")).rstrip("/")
        return url

    @property
    def email_configured(self) -> bool:
        return bool(self.brevo_api_key and self.brevo_sender_email and self.public_frontend_url)

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    def validate_for_runtime(self) -> None:
        if self.is_production:
            if self.secret_key.startswith("dev-only") or len(self.secret_key) < 32:
                raise RuntimeError("SECRET_KEY must be a strong random value in production.")
            if not self.cookie_secure:
                raise RuntimeError("COOKIE_SECURE must be true in production (HTTPS only).")
            if self.cookie_samesite.lower() not in {"lax", "strict", "none"}:
                raise RuntimeError("COOKIE_SAMESITE must be lax, strict, or none.")
            if self.cookie_samesite.lower() == "none" and not self.cookie_secure:
                raise RuntimeError("COOKIE_SAMESITE=none requires COOKIE_SECURE=true.")
            if not self.allowed_origins or any("*" in origin for origin in self.origins):
                raise RuntimeError("ALLOWED_ORIGINS must explicitly list production frontend origins.")
            if any(not origin.startswith("https://") for origin in self.origins):
                raise RuntimeError("Production ALLOWED_ORIGINS must use HTTPS.")
            if not self.trust_proxy:
                raise RuntimeError("TRUST_PROXY must be true when FastAPI is behind Caddy.")
            if not self.database_url.lower().startswith(
                ("postgres://", "postgresql://", "postgresql+psycopg://")
            ):
                raise RuntimeError("Production DATABASE_URL must use PostgreSQL.")
            if self.llm_provider not in {"mock", "openai"}:
                raise RuntimeError("LLM_PROVIDER must be mock or openai.")
            if self.llm_provider == "openai" and (not self.llm_base_url or not self.llm_model):
                raise RuntimeError("LLM_BASE_URL and LLM_MODEL are required when LLM_PROVIDER=openai.")


@lru_cache
def get_settings() -> Settings:
    return Settings()
