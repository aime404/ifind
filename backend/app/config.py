"""Application settings loaded from environment variables."""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Database
    DATABASE_URL: str = "sqlite+aiosqlite:///:memory:"
    DATABASE_URL_DIRECT: str = ""

    # JWT
    JWT_SECRET: str = "dev-insecure-secret-key-change-in-production"
    JWT_EXPIRE_MINUTES: int = 60

    # Admin seed
    ADMIN_EMAIL: str = ""
    ADMIN_PASSWORD: str = ""
    ADMIN_FULL_NAME: str = "Admin"

    # Cloudinary
    CLOUDINARY_CLOUD_NAME: str = ""
    CLOUDINARY_API_KEY: str = ""
    CLOUDINARY_API_SECRET: str = ""

    # SMTP
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_APP_PASSWORD: str = ""
    EMAIL_FROM: str = ""

    # Matching
    MATCH_STRONG_THRESHOLD: float = 0.65

    # CORS
    CORS_ORIGINS: str = "http://localhost:5173"

    # Test database (for test suite against Postgres)
    TEST_DATABASE_URL: str = ""

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8", "extra": "ignore"}

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


settings = Settings()  # type: ignore[call-arg]
