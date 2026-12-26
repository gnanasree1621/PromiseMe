# PromiseMe technical details

## Architecture and workflows

React/Vite renders the application. All requests use the same-origin `/api` endpoint. Express handles validation and identity, MongoDB stores data, and the browser receives only the authenticated user's view.

Authentication: registration validates a normalized email and password, stores a salted scrypt hash, creates a random 256-bit session token and stores **only its SHA-256 hash** with expiry in MongoDB. Cookies are HTTP-only, SameSite Strict, and Secure under production HTTPS. Sign out invalidates the stored session. An IP/email-window limiter guards authentication attempts. Database operations are scoped to the authenticated user's MongoDB ID, never a client-supplied owner.

## Database collections and indexes

| Collection | Fields | Index |
|---|---|---|
| users | _id, name, email, passwordHash, createdAt | unique email |
| profiles | _id (user ID), state, version | unique _id |
| sessions | _id (hashed token), userId, expiresAt | TTL expiresAt |
| auth_attempts | _id (hashed window key), count, expiresAt | TTL expiresAt |

A profile's state contains an array of promises, letter records and settings. Each promise carries title, reason, category, minutes, creation date, archived flag, pause periods, tasks, source, check-in dates, comeback start and completed challenge days. A profile update is version-checked to reject concurrent overwrites. No plaintext password, API key or session token is stored in the database.

## API endpoints

| Method | Endpoint | Authentication | Request/response |
|---|---|---|---|
| GET | /api/health | None | MongoDB connectivity status |
| POST | /api/auth/register | None | name, email, password → safe user view/session cookie |
| POST | /api/auth/login | None | email, password → safe user view/session cookie |
| GET | /api/auth/me | Session | name, email |
| POST | /api/auth/logout | Session | Invalidates current session |
| GET | /api/data | Session | Promises, safe letters, settings, current date, AI availability |
| POST | /api/data | Session | One authorized state-changing action below |

Action payloads (JSON):
- create: type, title, reason, category, minutes, useAI (optional true)
- check: type, id; toggle today's completion only
- archive: type, id; toggle archived state, preserve history
- edit: type, id, reason
- comeback: type, id; start three-day recovery after a missed day
- letter: type, body; seal to December 31
- settings: type, name, timezone, reminder (HH:MM), enabled

All POSTs require the request Origin to match the deployment origin. Responses use private/no-store cache headers. API returns 400 for invalid actions, 401 without valid auth, 403 for an invalid origin, 404 for unknown records, 409 for concurrent writes, 429 for authentication limits and 500 for unanticipated server errors.

## Feature logic

- **AI Promise Coach**: A goal title, category and time budget generate seven achievable daily tasks. Actual Gemini mode requires user opt-in and valid server-side configuration; failure returns a labeled template plan. Displayed task rotates according to days since promise creation.
- **Daily check-in and streaks**: Date keys are calculated using the selected timezone. Current streak includes today or yesterday if today's not completed; longest streak scans chronological distinct check-in dates. Dashboard's overall activity streak is days with at least one check-in; per-promise streaks are displayed separately.
- **Comeback Mode**: A missed previous day qualifies a user for a three-day challenge. Today's check-in counts toward it. The original check dates remain intact. Completed prior challenges are preserved in a counter.
- **Future Self Letter**: The server removes the body from data responses before the stored unlock date. A letter sealed December 31 unlocks the following December 31. The body remains in MongoDB, not browser state, until unlocked.
- **Growth Garden**: Growth stage derives from total check-ins (0–6 seedling, 7–20 sprout, 21–29 plant, 30+ bloom). Missed days do not reset accumulated growth.
- **Why I Started**: Original reason is captured and displayed; user may edit it.
- **Promise Wrapped**: Reports by year include distinct active days, completed check-ins, possible check-ins, completion rate, longest promise streak, per-month rates and best month. Active periods begin at each promise creation date, paused intermediate dates are omitted; reports stop at today for the current year. Download a text summary.
- **Achievements**: Milestones based on actual overall activity streak and recovery challenge completion.
- **Reminders**: The open tab checks local time and displays an in-app reminder, with browser notifications when permitted. No service worker/background scheduling.

## Deployment/security checklist

Separate the configuration for development and production. Do not share environment files. Review account enumeration, distributed rate limits, session revocation, retention/deletion, password recovery, email verification, backups and monitoring before serving a large public audience. No admin dashboard or data export/deletion workflow is included in this initial release. Users should avoid entering highly sensitive information in letters because there is no end-to-end encryption.
