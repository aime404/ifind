# iFind — Data Model

> All tables use **UUID** primary keys and **created_at** / **updated_at** timestamps (server-default `now()`, `updated_at` auto-updates on change).

---

## Entity-Relationship Overview

```
users 1──N reports
users 1──N notifications
users 1──N messages
users 1──N email_change_requests
users 1──N password_reset_tokens
users 1──N audit_logs (as actor)

reports (lost) N──N reports (found) via matches
matches 1──1 conversations
conversations 1──N messages
```

---

## Tables

### `users`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| id | UUID | PK, default gen | |
| email | VARCHAR(255) | UNIQUE, NOT NULL | Stored lowercase, case-insensitive |
| password_hash | VARCHAR(255) | NOT NULL | bcrypt |
| full_name | VARCHAR(150) | NOT NULL | |
| phone | VARCHAR(30) | NULL | Optional |
| bio | VARCHAR(200) | NULL | Max 200 chars |
| avatar_url | TEXT | NULL | Cloudinary URL |
| avatar_public_id | VARCHAR(255) | NULL | For Cloudinary deletion |
| role | ENUM(`user`, `admin`) | NOT NULL, default `user` | |
| preferred_language | ENUM(`en`, `fr`, `rw`) | NOT NULL, default `en` | |
| theme_preference | ENUM(`light`, `dark`, `system`) | NOT NULL, default `system` | |
| email_notifications_enabled | BOOLEAN | NOT NULL, default `true` | |
| share_phone_with_matches | BOOLEAN | NOT NULL, default `false` | |
| email_verified | BOOLEAN | NOT NULL, default `false` | |
| token_version | INTEGER | NOT NULL, default `0` | Incremented to invalidate all JWTs |
| is_active | BOOLEAN | NOT NULL, default `true` | |
| deleted_at | TIMESTAMPTZ | NULL | Soft-delete / account deletion |
| created_at | TIMESTAMPTZ | NOT NULL, server default | |
| updated_at | TIMESTAMPTZ | NOT NULL, auto-update | |

**Indexes:** unique on `lower(email)`.

---

### `reports`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| id | UUID | PK | |
| user_id | UUID | FK → users.id, NOT NULL | Indexed |
| type | ENUM(`lost`, `found`) | NOT NULL | |
| name | VARCHAR(200) | NOT NULL | Item name |
| description | TEXT | NOT NULL | |
| category | ENUM(`phone`, `electronics`, `bag`, `documents_id`, `keys`, `clothing`, `books`, `wallet`, `other`) | NOT NULL | |
| location | VARCHAR(300) | NOT NULL | Free-text, e.g. "Library, 2nd floor" |
| event_date | DATE | NOT NULL | Date item was lost/found |
| image_url | TEXT | NULL | Cloudinary URL |
| image_public_id | VARCHAR(255) | NULL | For Cloudinary deletion |
| status | ENUM(`submitted`, `under_review`, `matched`, `resolved`) | NOT NULL, default `submitted` | |
| moderation_state | ENUM(`visible`, `hidden`, `flagged`, `duplicate`) | NOT NULL, default `visible` | |
| created_at | TIMESTAMPTZ | NOT NULL | |
| updated_at | TIMESTAMPTZ | NOT NULL | |

**Indexes:** `(type, status, category)`, FK index on `user_id`.

---

### `matches`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| id | UUID | PK | |
| lost_report_id | UUID | FK → reports.id, NOT NULL | Indexed |
| found_report_id | UUID | FK → reports.id, NOT NULL | Indexed |
| score | FLOAT | NOT NULL | Combined score (0–1) |
| text_score | FLOAT | NOT NULL | TF-IDF cosine similarity |
| status | ENUM(`pending`, `confirmed`, `rejected`) | NOT NULL, default `pending` | |
| created_at | TIMESTAMPTZ | NOT NULL | |
| updated_at | TIMESTAMPTZ | NOT NULL | |

**Constraints:** UNIQUE `(lost_report_id, found_report_id)`.

---

### `notifications`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| id | UUID | PK | |
| user_id | UUID | FK → users.id, NOT NULL | Indexed |
| type | VARCHAR(50) | NOT NULL | e.g. `match_found`, `match_confirmed` |
| title_key | VARCHAR(100) | NOT NULL | i18n key for the title |
| payload | JSONB | NULL | Additional data (report ids, match id, etc.) |
| is_read | BOOLEAN | NOT NULL, default `false` | |
| email_sent | BOOLEAN | NOT NULL, default `false` | |
| created_at | TIMESTAMPTZ | NOT NULL | |
| updated_at | TIMESTAMPTZ | NOT NULL | |

---

### `conversations`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| id | UUID | PK | |
| match_id | UUID | FK → matches.id, UNIQUE, NOT NULL | One conversation per match |
| created_at | TIMESTAMPTZ | NOT NULL | |

---

### `messages`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| id | UUID | PK | |
| conversation_id | UUID | FK → conversations.id, NOT NULL | Indexed |
| sender_id | UUID | FK → users.id, NOT NULL | Indexed |
| body | TEXT | NOT NULL | |
| read_at | TIMESTAMPTZ | NULL | |
| created_at | TIMESTAMPTZ | NOT NULL | |

---

### `email_change_requests`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| id | UUID | PK | |
| user_id | UUID | FK → users.id, NOT NULL | Indexed |
| new_email | VARCHAR(255) | NOT NULL | |
| code_hash | VARCHAR(255) | NOT NULL | bcrypt hash of the 6-digit code |
| expires_at | TIMESTAMPTZ | NOT NULL | 15 minutes from creation |
| attempts | INTEGER | NOT NULL, default `0` | Max 5 |
| used_at | TIMESTAMPTZ | NULL | Set when code is confirmed |
| created_at | TIMESTAMPTZ | NOT NULL | |

---

### `password_reset_tokens`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| id | UUID | PK | |
| user_id | UUID | FK → users.id, NOT NULL | Indexed |
| code_hash | VARCHAR(255) | NOT NULL | bcrypt hash of the 6-digit code |
| expires_at | TIMESTAMPTZ | NOT NULL | 15 minutes from creation |
| attempts | INTEGER | NOT NULL, default `0` | Max 5 |
| used_at | TIMESTAMPTZ | NULL | Set when code is used |
| created_at | TIMESTAMPTZ | NOT NULL | |

---

### `audit_logs`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| id | UUID | PK | |
| actor_id | UUID | FK → users.id, NULL | NULL for system actions |
| action | VARCHAR(100) | NOT NULL | e.g. `report.status_changed`, `user.deactivated` |
| entity_type | VARCHAR(50) | NOT NULL | e.g. `report`, `user`, `match` |
| entity_id | UUID | NOT NULL | |
| reason | TEXT | NULL | Required for admin moderation actions |
| before | JSONB | NULL | State before change |
| after | JSONB | NULL | State after change |
| created_at | TIMESTAMPTZ | NOT NULL | |

**Indexes:** `actor_id`, `(entity_type, entity_id)`, `created_at`.

---

## Enum Values

| Enum | Values |
|------|--------|
| UserRole | `user`, `admin` |
| Language | `en`, `fr`, `rw` |
| ThemePreference | `light`, `dark`, `system` |
| ReportType | `lost`, `found` |
| ReportCategory | `phone`, `electronics`, `bag`, `documents_id`, `keys`, `clothing`, `books`, `wallet`, `other` |
| ReportStatus | `submitted`, `under_review`, `matched`, `resolved` |
| ModerationState | `visible`, `hidden`, `flagged`, `duplicate` |
| MatchStatus | `pending`, `confirmed`, `rejected` |

---

## Key Rules

1. **Foreign keys** are indexed for join performance.
2. **Status changes**, match decisions, moderation actions, and security-relevant account actions create an `audit_logs` row **in the same transaction**.
3. **Verification codes** (email change, password reset) are stored as **bcrypt hashes only**.
4. **Images** are stored in Cloudinary; only URLs and `public_id`s live in the database.
5. **Email uniqueness** is enforced case-insensitively via `lower(email)`.
6. **Token invalidation** uses `token_version`: incrementing it invalidates all previously issued JWTs for that user.
