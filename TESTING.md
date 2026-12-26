# Validation and testing

## Automated tests
Run `npm test` (logic, actions, password hashing and mocked Gemini response), then `npm run build` (TypeScript and Vite production bundling). Syntax checks are also supported with `node --check backend/server.mjs`.

## End-to-end test with your Atlas database
Use a test database (e.g. `promiseme_test`) and your own temporary test accounts. Do not use real private letter content.

| Test | Steps | Expected |
|---|---|---|
| Database connection | Set MONGODB_URI, start API, open /api/health | status ok |
| Register | Fill name, email, strong 12+ character password | Authenticated welcome |
| Duplicate email | Register again with same normalized email | Rejected |
| Invalid credentials | Sign in with wrong password | Rejected |
| Promise | Create a resolution and enter reason/category/minutes | 7 action tasks |
| Check-in | Check and uncheck a promise; refresh | Stored latest state |
| Persistence | Sign out and back in, optionally use another device | Same promise history |
| Account isolation | Register a separate test account | No other user's data |
| Archive | Archive then restore a promise | History preserved |
| Motivation | Edit reason | Updated reason appears |
| Growth | Complete promise on successive days | Check-in totals and stage update |
| Letter | Seal a dummy letter before Dec 31 | Body absent in /api/data response |
| Reports | Check analytics and Wrapped | Values calculated from actual records |
| Settings | Set name, timezone and enabled reminder | Saved after refresh |
| Notifications | Keep tab open at reminder time | In-app reminder; optional browser notification |
| Gemini | Opt in with valid API config | Gemini plan or clearly labeled fallback |
| Mobile | Inspect at 360px viewport | Responsive navigation and cards |
| Logout | Sign out then request /api/data | 401 |
| Origin protection | POST with another origin | 403 |

Do not artificially alter production database timestamps to test dates. Date-specific logic is tested using explicit test dates in the unit suite.
