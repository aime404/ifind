# iFind — Campus Lost & Found System

A smart matching system that helps students and staff recover lost items on campus. Reports lost and found items, matches them automatically using TF-IDF + cosine similarity, and lets users verify matches and arrange recovery through real-time chat.

## Tech Stack

| Layer | Technology |
|-------|------------|
| Backend | Python 3.11+, FastAPI, SQLAlchemy 2.x, Alembic |
| Database | Neon PostgreSQL |
| Web | React 18, Vite, TypeScript, React Router, TanStack Query, react-i18next, openapi-fetch |
| Mobile | React Native + Expo |
| Auth | JWT bearer tokens |
| Images | Cloudinary |
| Email | Gmail SMTP (multilingual en/fr/rw templates) |
| Chat | WebSockets |

## Repo Structure

```
ifind/
├── backend/        ← FastAPI API server
│   ├── app/        ← Application code
│   ├── alembic/    ← Database migrations
│   ├── scripts/    ← Admin, schema export, and test scripts
│   ├── tests/      ← pytest tests (SQLite & Postgres)
│   └── .env.example
├── web/            ← React + Vite + TypeScript web application
│   ├── src/        ← Auth, reports, components, context, i18n
│   ├── public/     ← Static assets
│   └── openapi.json← Exported OpenAPI schema
├── mobile/         ← Expo mobile app
├── docs/           ← DATA_MODEL.md, SPEC.md, API.md
└── README.md
```

## Prerequisites

- Python 3.11+
- Node.js 20+ (tested on Node v26.4.0, npm 11+)
- A [Neon](https://neon.tech) PostgreSQL database
- A [Cloudinary](https://cloudinary.com) account (for image uploads)
- A Gmail account with an [App Password](https://support.google.com/accounts/answer/185833) (for email notifications)

---

## Running Backend and Web Together on Windows

Follow these steps in two separate PowerShell terminal windows.

### Terminal 1: Start Backend (FastAPI)

```powershell
# Navigate to backend directory
cd "D:\Final Year\ifind\backend"

# Activate virtual environment
.venv\Scripts\Activate.ps1

# (Optional) If running database migrations:
alembic upgrade head

# Start API server on http://localhost:8000
python -m uvicorn app.main:app --reload --port 8000
```

- **OpenAPI Swagger UI**: http://localhost:8000/docs
- **Health Check**: http://localhost:8000/api/health

### Terminal 2: Start Web Frontend (React + Vite)

```powershell
# Navigate to web directory
cd "D:\Final Year\ifind\web"

# Install dependencies (if first time)
npm install

# Start Vite dev server on http://localhost:5173
npm run dev
```

Open your browser at **http://localhost:5173** to interact with the full web app.

---

## Web Frontend Development & Scripts

Inside `web/`:

| Command | Description |
|---------|-------------|
| `npm run dev` | Starts Vite local development server on `http://localhost:5173` |
| `npm run build` | Compiles TypeScript with `tsc` and bundles production assets in `dist/` |
| `npm test` | Runs Vitest component & unit tests with React Testing Library |
| `npm run gen-types` | Exports backend OpenAPI schema and generates typed TypeScript bindings in `src/api/schema.d.ts` without starting the server |
| `npm run preview` | Previews the production build locally |

### Features in Phase 7 & 8

- **Typed API Client**: Built using `openapi-fetch` + `openapi-typescript` for complete type safety against the backend.
- **Multilingual (i18n)**: English (`en`), French (`fr`), and Kinyarwanda (`rw`) supported throughout the UI and error codes.
- **Theming**: Light, Dark, and System theme toggle with CSS variable color palette and persistent preferences.
- **Authentication**: Sign in, register, forgot-password, and reset-password flows with JWT stored in `localStorage` and automatic 401 handling.
- **Browse Reports**: Search by keyword/location, filter by type (lost/found), category (9 campus categories), status, date range, with responsive card grid and pagination.
- **Report Details**: Item photo, metadata, description, author information (name & avatar only), and owner actions.
- **Create Report**: Lost/Found toggle, 9 categories, location, date, and optional photo upload with client-side validation (JPEG/PNG/WebP, ≤ 5 MB) and instant preview.
- **My Reports**: Status tabs (All, Lost, Found, Active, Resolved), edit reports, delete with confirmation, and mark resolved when eligible.
- **Matches & Notifications**: Bell dropdown + `/notifications` page with auto-refetch, `/matches` list and side-by-side `/matches/:id` comparison with role-based actions (finder confirms, lost-owner expresses interest, either party declines).
- **Real-Time Chat**: `/chat` WebSocket messaging (JWT sent in first `{"type": "auth", "token": ...}` message rather than URL query string), exponential backoff auto-reconnect, read receipts, 1000-character counter, and phone visibility gated by user preference.
- **Profile & Settings**: Edit profile, upload/replace/remove avatar, change email via verification code, change password, language/theme/notification preferences, activity summary, and account deletion.
- **Admin Dashboard (`/admin/*`)**: Role-gated (non-admins receive 403) with responsive sidebar for Overview (stats + Recharts visualizations), Reports moderation (hide/flag/duplicate/restore/status/delete with required reason modals), Matches oversight, Users management & activity inspection, Audit Log viewer with JSON diff expansion and authenticated CSV blob export, and System info.

---

## Backend Environment Configuration (`backend/.env`)

Fill in `backend/.env` based on `backend/.env.example`:

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | Neon pooled connection string: `postgresql+psycopg://...sslmode=require` |
| `DATABASE_URL_DIRECT` | Neon direct connection string (used by Alembic migrations) |
| `JWT_SECRET` | Secret key for JWT authentication (minimum 32 characters) |
| `ADMIN_EMAIL` | Initial administrator email address |
| `ADMIN_PASSWORD` | Initial administrator password |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud identifier |
| `CLOUDINARY_API_KEY` | Cloudinary API access key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |
| `SMTP_USER` | Gmail address for SMTP notifications |
| `SMTP_APP_PASSWORD` | Gmail App Password |
| `EMAIL_FROM` | From address for outgoing emails |

---

## Running Backend Tests

```powershell
cd "D:\Final Year\ifind\backend"
.venv\Scripts\Activate.ps1

# Run tests on in-memory SQLite (fast local development):
$env:USE_SQLITE="1"
python -m pytest tests/ -v

# Run tests against separate Postgres test database:
Remove-Item Env:\USE_SQLITE -ErrorAction SilentlyContinue
python -m pytest tests/ -v
```

---

## Development Notes

- **Never** commit `.env` files — they are gitignored.
- All database schema updates go through Alembic migrations.
- CORS is configured to allow `http://localhost:5173` for web development.
- Rate limiting is active on authentication and report creation endpoints.
