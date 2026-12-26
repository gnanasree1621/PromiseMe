# ♡ PromiseMe
**A promise to yourself.**

A responsive resolution tracker that turns commitments into daily, achievable actions. This independent edition retains the original PromiseMe interface and uses MongoDB Atlas instead of ChatGPT Sites' hosted database/authentication.

## What's inside

- React + TypeScript + Vite frontend with lavender, pastel pink, sage green and cream UI.
- Express + Node.js backend.
- MongoDB Atlas persistent database, isolated per account.
- Email/password registration and login with salted scrypt password hashing, hashed database-backed sessions, HTTP-only SameSite cookies, login attempt limits and origin checks.
- Six core features: AI Promise Coach, Comeback, Future Self Letter, Growth Garden, Why I Started and Promise Wrapped.
- Daily check-ins, current/best streaks, achievements, monthly analytics, reminders and settings.
- Optional Gemini API integration, with labeled template fallback.
- Unit tests, example environment configuration, API & data documentation, and Render deployment guide.

## 1. Requirements

Install Node.js 22.13+ (22.18+ or 24 recommended), npm, Git and VS Code/AntiGravity or your preferred editor.
Create a MongoDB Atlas account and a cluster if you do not already have one. No real credentials are included in this project.

## 2. MongoDB Atlas

1. In [MongoDB Atlas](https://cloud.mongodb.com/), create or select a project and cluster.
2. Create a database user with **readWrite** access scoped to the `promiseme` database. This is separate from your Atlas login.
3. Add your development machine's public IP to the Atlas project IP access list. For deployment add the hosting service's allowed outbound IPs/CIDRs instead. Do not allow unrestricted IP access by default.
4. In the cluster's **Connect** flow choose Drivers / Node.js. Copy the connection URI. Replace the placeholders with the database user credentials; URL-encode reserved characters in passwords.
5. You do not need to create collections manually; the application creates indexes and records on first use.

Reference: https://www.mongodb.com/docs/atlas/driver-connection/

## 3. Run locally (Windows)

Extract this ZIP and open PowerShell in the **PromiseMe** directory (the folder containing package.json).

```powershell
npm ci
Copy-Item .env.example .env
notepad .env
```

Replace the connection string placeholder in the local .env file. For example:

```dotenv
MONGODB_URI=mongodb+srv://YOUR_USER:YOUR_URL_ENCODED_PASSWORD@YOUR_CLUSTER.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB=promiseme
PORT=4000
NODE_ENV=development
APP_ORIGIN=
GEMINI_API_KEY=
GEMINI_MODEL=
```

Keep the actual .env out of Git, chat and screenshots. Do not put the URI or keys into any frontend variable.

Run both frontend and backend:

```powershell
npm run dev
```

Open **http://localhost:5173**. First, register an account and create your first promise. Data is stored in MongoDB Atlas, not browser local storage.

Alternatively open two terminals in the same project root:
- Terminal 1: `npm run dev:api`
- Terminal 2: `npm run dev:web`

If port 5173 is occupied, stop the other process first. The local API listens on port 4000 by default, and the Vite development server proxies /api requests to it.

To run the built production bundle locally (no HTTPS cookies in local development):
```powershell
npm run build
npm start
```
Open **http://localhost:4000**.

## 4. Optional Gemini API Coach

Create a Gemini API key from [Google AI Studio](https://aistudio.google.com/). Choose a model **available to your own Gemini API account** that supports the generateContent endpoint and JSON output. Model availability and pricing can change; check the provider's [models](https://ai.google.dev/gemini-api/docs/models) and [API reference](https://ai.google.dev/api/generate-content).

Add these two values only to server environment variables:
```dotenv
GEMINI_API_KEY=YOUR_KEY
GEMINI_MODEL=YOUR_SUPPORTED_MODEL_ID
```

Restart the server. When creating a promise, select the Gemini checkbox to explicitly opt in. Only the title, category and available minutes are sent to Google, not the private reason or sealed letter. The backend requests seven short actions, validates the response, and stores the result. It labels plans as Gemini or Template. If the key/model is missing or a provider request fails, the app still works using template-based planning. No key or live provider access is included in the ZIP.

## 5. Deploy independently

Follow **DEPLOYMENT.md** for one-service Render hosting. The Express service serves the built React frontend and API on the same domain, which simplifies cookies and origin checks. You can also use any Node hosting provider with HTTPS and outbound MongoDB access; adapt the same build and start commands.

## 6. Tests

```powershell
npm test
npm run build
```

The unit suite covers check-ins, streaks, comeback, sealed-letter visibility, annual report calculations, archive retention, input validation, password hashing and a mocked Gemini success/fallback. See TESTING.md for steps to test against your own Atlas account.

## Important limitations

- No live MongoDB Atlas account or Gemini key was supplied for this export, so a real provider connection has **not** been end-to-end tested here.
- Registered accounts are independent from the earlier ChatGPT-hosted PromiseMe. Previous data is not automatically migrated.
- Email/password authentication is implemented, but email verification, forgotten-password recovery, MFA and social login are not included.
- Letters are protected by authenticated server-side date checks; they are **not end-to-end encrypted** (a database administrator with access can read stored content).
- Reminders are in-app/browser notifications while the tab is open, not background push; browser support and permission are required.
- Coach plans are seven-day repeating plans, not a continuous autonomous AI coach. Annual reports are summaries to date, not forecasts. The share option downloads a text report.
- Date calculations follow the user's selected timezone. During archive, intermediate days are excluded from the report. Daily check-ins are one per promise per date.
- Before public release, review security, privacy, account recovery, backups, monitoring, abuse protection, accessibility and policies. No hosting costs or quota guarantees are made.

## Project navigation

```
PromiseMe/
  frontend/
    index.html
    vite.config.ts
    public/favicon.svg
    src/
      main.tsx          # independent sign up/sign in
      Dashboard.tsx     # all tracker modules
      styles.css        # responsive visual theme
  backend/
    server.mjs          # MongoDB, APIs and authentication
    actions.mjs         # authorized state changes and date locks
    security.mjs        # password/session helpers
    coach.mjs           # AI & template planning
    dev.mjs             # local development launcher
  shared/model.ts       # date, streak, template and reporting logic
  tests/promises.test.mjs
  package.json
  package-lock.json
  tsconfig.json
  .env.example
  .gitignore
  README.md
  DEPLOYMENT.md
  TECHNICAL_DETAILS.md
  TESTING.md
```
