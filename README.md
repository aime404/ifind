# iFind — Campus Lost & Found System

A smart matching system that helps students and staff recover lost items on campus. Reports lost and found items, matches them automatically using TF-IDF + cosine similarity, and lets users verify matches and arrange recovery through real-time chat.

## Tech Stack

| Layer | Technology |
|-------|------------|
| Backend | Python 3.11+, FastAPI, SQLAlchemy 2.x, Alembic |
| Database | Neon PostgreSQL |
| Web | React + Vite + TypeScript |
| Mobile | React Native + Expo |
| Auth | JWT bearer tokens |
| Images | Cloudinary |
| Email | Gmail SMTP |
| Chat | WebSockets |

## Repo Structure

```
ifind/
├── backend/        ← FastAPI API server
│   ├── app/        ← Application code
│   ├── alembic/    ← Database migrations
│   ├── tests/      ← pytest tests
│   └── .env.example
├── web/            ← React + Vite web app
├── mobile/         ← Expo mobile app
├── docs/           ← DATA_MODEL.md, SPEC.md, API.md
└── README.md
```

## Getting Started

### Prerequisites

- Python 3.11+
- Node.js 18+
- A [Neon](https://neon.tech) PostgreSQL database
- A [Cloudinary](https://cloudinary.com) account (for image uploads)
- A Gmail account with an [App Password](https://support.google.com/accounts/answer/185833) (for email notifications)

### 1. Backend Setup

```bash
cd ifind/backend

# Create virtual environment
python -m venv .venv

# Activate it
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt
```

### 2. Environment Variables

```bash
# Copy the example and fill in your values
cp .env.example .env
```

Open `backend/.env` and fill in:

| Variable | Where to get it |
|----------|----------------|
| `DATABASE_URL` | Neon dashboard → Connection Details → Pooled connection string. Replace `postgresql://` with `postgresql+psycopg://`. Must include `?sslmode=require`. |
| `DATABASE_URL_DIRECT` | Same as above but use the **direct** (non-pooler) host. Used only by Alembic migrations. |
| `JWT_SECRET` | Generate a random string: `python -c "import secrets; print(secrets.token_hex(32))"` |
| `ADMIN_EMAIL` | Email for the first admin account |
| `ADMIN_PASSWORD` | Password for the first admin account (min 8 chars) |
| `ADMIN_FULL_NAME` | Display name for the first admin |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary dashboard → Cloud Name |
| `CLOUDINARY_API_KEY` | Cloudinary dashboard → API Key |
| `CLOUDINARY_API_SECRET` | Cloudinary dashboard → API Secret |
| `SMTP_USER` | Your Gmail address |
| `SMTP_APP_PASSWORD` | Gmail → Security → App Passwords → generate one |
| `EMAIL_FROM` | Sender address for emails (can be same as SMTP_USER) |

### 3. Run Migrations

```bash
cd ifind/backend

# Run Alembic migrations against your Neon database
alembic upgrade head
```

### 4. Start the API Server

```bash
cd ifind/backend
uvicorn app.main:app --reload --port 8000
```

The API is now running at `http://localhost:8000`.

- **OpenAPI docs**: http://localhost:8000/docs
- **Health check**: http://localhost:8000/api/health

On first startup, if `ADMIN_EMAIL` and `ADMIN_PASSWORD` are set in `.env` and no admin exists in the database, an admin account will be seeded automatically.

### 5. Run Tests

```bash
cd ifind/backend
pytest -v
```

Tests use an **in-memory SQLite** database — no Neon connection needed.

## API Endpoints (Phase 1)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/health` | — | Health check |
| POST | `/api/auth/register` | — | Register a new user |
| POST | `/api/auth/login` | — | Log in (rate-limited) |
| GET | `/api/auth/me` | Bearer | Get current user profile |

## Development Notes

- **Never** commit `.env` files — they are in `.gitignore`.
- All schema changes go through Alembic — never hand-edit the Neon schema.
- The pooled connection URL (host contains `-pooler`) is for the running API.
- The direct connection URL is for Alembic migrations only.
- JWT tokens include a `token_version` claim; incrementing a user's `token_version` invalidates all their existing tokens.
