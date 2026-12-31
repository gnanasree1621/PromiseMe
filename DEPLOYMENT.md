# Deploy PromiseMe with MongoDB Atlas

## Recommended architecture

**Browser → HTTPS Render Node/Express web service → MongoDB Atlas**. The same Express service sends the React build and API responses. Optional AI requests go from the server to Gemini over HTTPS; keys never appear in client code.

## A. Prepare the project and GitHub repository

1. Follow README.md to run locally. Verify sign-up, check-in, refresh and sign-in.
2. Create a new private GitHub repository named `promiseme`.
3. In the extracted project directory, ensure that .env is ignored:
```powershell
git init
git check-ignore .env
git add .
git status
git commit -m "Initial PromiseMe application"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/promiseme.git
git push -u origin main
```
Before committing, check that no .env, API keys, actual MongoDB URI or node_modules are staged. Keep the .env.example placeholders.

## B. Create Render Web Service

Open https://dashboard.render.com/ and choose **New → Web Service**. Connect the repository and select the branch. Choose a runtime that supports the Node version in package.json.

| Field | Value |
|---|---|
| Name | promiseme (or your unique name) |
| Runtime | Node |
| Root directory | Leave blank (package.json is at repository root) |
| Build command | npm ci --include=dev && npm run build |
| Start command | npm start |
| Health check path | /api/health |

Set these environment variables on Render (do not commit them):
- `MONGODB_URI`: Your real Atlas driver URI.
- `MONGODB_DB`: promiseme.
- `NODE_ENV`: production.
- `APP_ORIGIN`: your exact public HTTPS URL such as the assigned onrender.com origin, without trailing slash. If the service is given its URL only after creation, add this value afterward and redeploy.
- `GEMINI_API_KEY` and `GEMINI_MODEL`: server-side variables for AI Personalized Plans (never commit them or prefix with `VITE_`). Use a free-tier Google AI Studio key and a model ID that supports `generateContent` for your account. Verify available models with:
  ```bash
  curl -H "x-goog-api-key: YOUR_API_KEY" https://generativelanguage.googleapis.com/v1beta/models
  ```
  Choose a model whose `supportedGenerationMethods` includes `"generateContent"` (for example an active Flash model shown for your key), and set `GEMINI_MODEL` to its ID (with or without the `models/` prefix). On startup, PromiseMe automatically verifies the configured model and logs a safe status line without printing your key.
Render supplies its own PORT; do not set it unless your host explicitly requires a fixed port.

The application deliberately refuses production startup without an HTTPS APP_ORIGIN. Secure HTTP-only cookies and exact-origin validation prevent careless cross-site requests. If using a custom domain, configure that domain in Render and update APP_ORIGIN accordingly.

## C. Allow Render to connect to Atlas

Use the hosting service's documented outbound IP addresses/ranges and add those to the Atlas project network access list. Restrict the database user to readWrite on the application database. If your hosting plan does not provide a suitably restricted network path, choose a supported hosting/network option rather than opening Atlas broadly. Keep Atlas TLS enabled.

See [Render's deployment documentation](https://render.com/docs/deploy-node-express-app) and [Atlas connection documentation](https://www.mongodb.com/docs/atlas/driver-connection/).

## D. Verify

1. Open the assigned HTTPS site URL.
2. Verify `/api/health` returns `{"status":"ok"}`.
3. Register a new test account and create a promise.
4. Mark today complete and refresh the browser.
5. Sign out and back in; your progress should remain.
6. Open a private window and confirm a second account cannot see the first account's data.
7. Seal a test letter; only its date metadata should display before December 31.
8. If Gemini is configured, open Promise Coach and click **Generate AI Plan** on a resolution (or opt in when creating a promise). Verify the **AI Personalized Plan** badge appears, refresh the page to confirm it stays saved from MongoDB, and verify fallback plans always show **Template Plan**.
9. Use the testing checklist before publicly sharing.

## Troubleshooting

- **MongoDB connection failed**: check password URL encoding, the Atlas network access list, DNS, database user permissions, and cluster availability.
- **403 Invalid request origin**: APP_ORIGIN must exactly match your site's HTTPS scheme and host, with no trailing slash. Do not disable origin validation.
- **Sign-in works locally but not on hosting**: verify HTTPS, Secure cookies, browser cookie settings and exact APP_ORIGIN.
- **Gemini fallback / Template Plan**: confirm `GEMINI_API_KEY` and `GEMINI_MODEL` are set on Render (not in frontend code), verify Render startup logs show `Promise Coach: Gemini model verified (...)`, confirm the model supports `generateContent`, and check your Google AI Studio free-tier quota limits. After changing Render env vars, redeploy/restart the service.
- **Build fails**: use the specified Node version, retain the lockfile and include dev dependencies during build.
- **Port errors**: do not bind a fixed production port if the host supplies PORT.
- **Database health fails**: look at Render logs for connection errors. Never print the database URI.
node_modules/
dist/
.env
.env.*
!.env.example
*.log
.DS_Store