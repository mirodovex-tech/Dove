# Dove

A personal New Year goal companion, habit tracker, and business assistant built step by step. It has a **backend API** and a **web app** that uses it.

## What the backend does

- **Accounts** – sign up and sign in with email and password.
- **Subscriptions** – 3 plans (`Free` $0/month, `Plus` $9/month, `Business` $29/month) with habit caps, AI daily quotas, and Market Test gating.
- **Habits** – each habit has a schedule: every day, chosen days of the week, or *N* times per week.
- **Check-ins** – mark a habit done on a date, with an optional note.
- **Stats** – current streak, longest streak and a completion rate for every habit.
- **Today** – one call that returns the daily screen: every active habit and whether it is done.
- **Dove AI** – structured card responses (`dove_message`, `quote_banner`, `task_checklist`, `video_card`, `action_draft`, `insight_stat`), checklist-to-habits conversion, habit tools, and a 100-persona customer simulation.
- **10-Slot Multi-API AI Router** – configure up to 10 AI providers (`AI_SLOT_1_*`..`AI_SLOT_10_*` in `backend/.env` across Groq, Google Gemini, OpenAI, OpenRouter, DeepSeek, and native Anthropic `/v1/messages`), routed automatically by task complexity (`low` / `medium` / `high`) and user subscription tier with 60s failure cooldown and automatic fallback.
- **API docs** – an interactive page where you can try every endpoint.

## What the web app does

- **Sign in or create an account** – with a one-click demo account (`demo@example.com` / `Demo1234!`).
- **Onboarding** – 5 sequential question cards after sign-up (gender, age, education, interested skills, and voice-to-text dreams) that build a personal daily schedule to tick off.
- **Today** – a prominent **3D Dove Hero Bubble** at the top of the screen, plus a floating **3D Dove Orb** quick-chat bubble, daily check-ins, streaks, and a progress ring.
- **Habits** – every habit with its streak and 30-day rate; create, edit, archive or delete.
- **Habit detail** – a 12-week calendar you can tap to mark or unmark any day, plus notes on check-ins.
- **New habit** – build one by hand, describe it in plain words, or get ideas for a goal.
- **Dove** – full-screen card-based goal companion, skill video recommendations, progress check-ins, and opt-in outreach drafts.
- **Market Test** – 100-persona customer pitch simulation with CSV catalog upload and breakdown cards (Business tier).
- **Plans** – switch between **Free** ($0/mo), **Plus** ($9/mo), and **Business** ($29/mo) and track usage.
- **Settings** – profile, timezone, password, plan management, and AI status.

It is a responsive single-page app: a sidebar on wide screens, a bottom tab bar on phones.

## The stack, and why

| Piece | Choice | Why |
| --- | --- | --- |
| Runtime | Node.js 20+ | Most third-party services ship a well-maintained Node SDK, and the same language runs the frontend. |
| Language | TypeScript | Catches mistakes early and lets the API and the frontend share types. |
| Framework | Hono | Small, TypeScript-first, and it runs on Node now and on edge or serverless platforms later. |
| Database | SQLite via `better-sqlite3` | One file, no server to run. |
| ORM | Drizzle | Type-safe queries, and the schema is plain TypeScript. |
| Validation | Zod | One schema validates requests *and* generates the OpenAPI document. |
| Tests | Vitest | Runs against an in-memory database in a few seconds. |
| Frontend | React 19 with Vite | The most widely known UI stack; Vite starts instantly and builds to static files. |
| Routing | React Router | Plain URLs for each screen, with deep links that survive a reload. |
| Styling | Tailwind CSS | Utility classes keep the design consistent without a separate stylesheet to maintain. |
| Icons | Lucide | One consistent icon set, tree-shaken so only what is used is shipped. |

The plan is for this app to talk to a lot of external APIs. Node and TypeScript were chosen for that: the official client libraries for Google, Stripe, Slack, GitHub and most others are Node-first, and outbound API calls are exactly what Node's async model is good at. Hono keeps the core small, so adding an integration means adding one module rather than fighting the framework.

## Getting started

Two terminals, one for each half:

```bash
# Terminal 1: the API on port 3000
cd backend
npm install
npm run db:seed      # optional: a demo account with 90 days of history
npm run dev
```

```bash
# Terminal 2: the web app on port 5173
cd frontend
npm install
npm run dev
```

Then open <http://localhost:5173> and sign in with `demo@example.com` / `Demo1234!`, or create an account.

The API's interactive docs are at <http://localhost:3000/docs>. The web app also forwards `/docs` and `/openapi.json` to the API, so <http://localhost:5173/docs> works too.

## Commands

Backend, inside `backend/`:

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the server with hot reload on port 3000. |
| `npm run build` | Compile TypeScript to `dist/`. |
| `npm start` | Run the compiled server. |
| `npm test` | Run the test suite. |
| `npm run typecheck` | Check types without building. |
| `npm run db:generate` | Create a SQL migration from changes to `src/db/schema.ts`. |
| `npm run db:migrate` | Apply pending migrations. The server also does this on start. |
| `npm run db:seed` | Add the demo account and sample data. |
| `npm run db:studio` | Browse the database in a web UI. |

Frontend, inside `frontend/`:

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the web app with hot reload on port 5173. |
| `npm run build` | Type-check, then build static files to `dist/`. |
| `npm run preview` | Serve the built files locally. |
| `npm run typecheck` | Check types without building. |

## API

Everything lives under `/api/v1`. Endpoints marked 🔒 need an `Authorization: Bearer <access token>` header.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/auth/register` | Create an account |
| `POST` | `/auth/login` | Sign in |
| `POST` | `/auth/refresh` | Swap a refresh token for a new token pair |
| `POST` | `/auth/logout` | Revoke a session |
| `GET` | `/auth/me` | Current user 🔒 |
| `PATCH` | `/auth/me` | Change name, timezone or week start 🔒 |
| `POST` | `/auth/change-password` | Change password; signs out everywhere 🔒 |
| `GET` | `/onboarding` | Get saved onboarding profile and dreams 🔒 |
| `POST` | `/onboarding` | Save onboarding answers and generate daily schedule 🔒 |
| `GET` | `/subscriptions/plans` | List Free, Plus, and Business plans |
| `GET` | `/subscriptions` | Current tier and usage limits 🔒 |
| `POST` | `/subscriptions/select` | Switch between Free, Plus, and Business 🔒 |
| `GET` | `/habits` | List habits with stats 🔒 |
| `POST` | `/habits` | Create a habit 🔒 |
| `GET` | `/habits/{habitId}` | One habit with stats 🔒 |
| `PATCH` | `/habits/{habitId}` | Update, archive or restore 🔒 |
| `DELETE` | `/habits/{habitId}` | Delete, including check-ins 🔒 |
| `GET` | `/habits/{habitId}/checkins` | List check-ins, newest first 🔒 |
| `PUT` | `/habits/{habitId}/checkins/{date}` | Mark done on a date 🔒 |
| `DELETE` | `/habits/{habitId}/checkins/{date}` | Undo 🔒 |
| `GET` | `/today` | The daily screen 🔒 |
| `GET` | `/ai/status` | Whether AI and video search are available, and which model 🔒 |
| `POST` | `/ai/habits/from-text` | Turn plain English into habits (nothing is saved) 🔒 |
| `POST` | `/ai/habits/suggestions` | Suggest habits for a goal (nothing is saved) 🔒 |
| `POST` | `/ai/habits/from-checklist` | Save items from a Dove checklist as habits 🔒 |
| `POST` | `/ai/chat` | Chat with Dove (typed cards, quick replies, tools, `check_in` intent) 🔒 |
| `POST` | `/ai/customer-test` | Run a 100-persona customer stress-test on a pitch 🔒 |
| `GET` | `/health` | Health check |

The OpenAPI document is at `/openapi.json`, which you can import into Postman, Insomnia or Bruno.

Errors always look the same:

```json
{ "error": { "code": "HABIT_NOT_FOUND", "message": "Habit not found" } }
```

## How the important parts work

### Sign-in

- An **access token** is a JWT that lasts 15 minutes and goes in the `Authorization` header.
- A **refresh token** is a random string that lasts 30 days. Only its hash is stored, and it is replaced every time it is used.
- If a refresh token that was already replaced is sent again, the server assumes it was stolen and revokes every session for that user.

### Dates

A habit completed "on Monday" means Monday where the user is, so check-ins are stored as plain dates (`2026-12-03`) rather than timestamps. Each user has a timezone, and the server uses it to decide what "today" is.

### Schedules and streaks

| Schedule | Streak counts | Rule |
| --- | --- | --- |
| `daily` | days | Consecutive days completed. |
| `specific_days` | days | Consecutive *scheduled* days completed; unscheduled days are skipped. |
| `times_per_week` | weeks | Consecutive weeks that reached the target. |

Today never breaks a streak: if a habit is not done yet today, the streak still counts up to yesterday. The same applies to the current week for weekly targets.

### AI

- **Provider.** Any service that speaks OpenAI's chat-completions API works; set `AI_BASE_URL` if it is not OpenAI. The key is read from the environment and never leaves the server.
- **Without a key** the server runs as usual. `/ai/status` reports `configured: false`, and the other AI endpoints answer `503 AI_NOT_CONFIGURED`, so a client can hide the AI features.
- **What is sent.** Only what the feature needs:

  | Endpoint | Sent to the AI service |
  | --- | --- |
  | `/ai/habits/from-text` | The text you type. Nothing else. |
  | `/ai/habits/suggestions` | The goal you type. Nothing else. |
  | `/ai/habits/from-checklist` | The checklist items you choose to save as habits. |
  | `/ai/chat` | Your messages, first name, habits/check-ins Dove looks up, and (for `check_in`) 14-day habit stats. Not your email, timezone or check-in notes. |
  | `/ai/customer-test` | Your product pitch and optional catalog text. |

- **Structured answers.** The model is asked for JSON that follows a strict schema, and the reply is checked against that schema before it is used. If it does not fit, the model is asked once to correct it.
- **Assistant actions.** In chat, the model does not touch the database itself. It asks for a tool call (`create_habit`, `log_checkin`, …), the server runs it for the signed-in user only, and the result goes back to the model. The reply lists what changed.
- **Budgets.** Each user has a per-minute and a per-day limit on AI requests (`AI_RATE_LIMIT_PER_MINUTE`, `AI_DAILY_LIMIT`); going over answers `429` with a `Retry-After` header.

### Web app

- **One origin.** The web app never needs the API's address. In development Vite forwards `/api`, `/docs` and `/openapi.json` to `http://127.0.0.1:3000`; for a deployment, set `VITE_API_URL` if the API is on another origin. The API's default `CORS_ORIGINS=*` already allows a browser on another port to call it.
- **Sessions.** Tokens are kept in `localStorage`. When a request comes back `401`, the app renews the access token once and retries; if that fails too, the user is sent back to sign in.
- **Fresh data.** Check-ins update the screen immediately and are rolled back if the request fails. After the assistant changes something, every screen reloads its data.
- **AI errors are shown, not hidden.** If the AI service is not configured, the AI screens say so and stay disabled. If a request fails (for example the provider rejects the key), the server's message appears in a red banner.

## Project layout

```
backend/
  src/
    index.ts          Starts the server
    app.ts            Builds the API: middleware, routes, OpenAPI document
    config.ts         Environment variables, validated with Zod
    openapi.ts        Small helpers for describing responses
    db/
      schema.ts       Tables – the source of truth for the database
      client.ts       Opens SQLite
      migrate.ts      Applies migrations
      seed.ts         Demo data
    lib/              Pure helpers: dates, streaks, passwords, tokens, errors
    middleware/       Authentication and error handling
    integrations/
      ai/             The AI client, prompts, tools and rate limits
    routes/           One file per resource
    schemas/          Request and response shapes
    services/         Logic that is not tied to HTTP
  tests/              One test file per area
  drizzle/            Generated SQL migrations

frontend/
  src/
    main.tsx          Starts React
    App.tsx           Routes and providers
    index.css         Tailwind and the shared button, input and card styles
    lib/
      api.ts          Every API call, token renewal and error type
      types.ts        Response shapes, mirroring backend/src/schemas
      dates.ts        Calendar-date and schedule helpers
      hooks.ts        Data loading and the AI status
    context/          Signed-in user, toasts, data refresh
    components/       Layout, habit form, shared UI pieces
    pages/            One file per screen
```

To add a feature: describe the data in `db/schema.ts` and run `npm run db:generate`; add or change request and response shapes in `schemas/`; write the handler in `routes/`; then add the call in `frontend/src/lib/api.ts` and the screen in `pages/`. The docs update themselves.

## Configuration

Copy `backend/.env.example` to `backend/.env` to change any of these. Everything has a sensible default, so the server also starts with no `.env` at all.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `0.0.0.0` | Interface to bind |
| `DATABASE_PATH` | `./data/app.db` | SQLite file; created if missing |
| `JWT_SECRET` | random in development | Secret used to sign access tokens. Required in production: `openssl rand -hex 32` |
| `ACCESS_TOKEN_TTL` | `15m` | Lifetime of an access token |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Lifetime of a refresh token |
| `CORS_ORIGINS` | `*` | Comma-separated browser origins allowed to call the API |
| `AI_API_KEY` | none | Key for the AI service. Empty means the AI endpoints are disabled |
| `AI_BASE_URL` | `https://api.openai.com/v1` | Base URL of the AI service |
| `AI_MODEL` | `gpt-6-luna` | Model to use |
| `AI_TIMEOUT_MS` | `30000` | How long to wait for the AI service |
| `AI_RATE_LIMIT_PER_MINUTE` | `20` | AI requests a user may make per minute |
| `AI_DAILY_LIMIT` | `200` | AI requests a user may make per day |
| `AI_SIMULATION_DAILY_LIMIT` | `5` | 100-persona customer tests a user may run per day |
| `YOUTUBE_API_KEY` | none | Optional YouTube Data API key for resolving `video_card` links directly |

## Adding Google sign-in later

The database is ready for it: `oauth_accounts` links a user to an account at an external provider, and a user can have a password, an external account, or both. Adding the feature means one new route that verifies the Google token, finds or creates the user, and issues the same token pair as `/auth/login`.

## Ideas for what comes next

- Deploying: the frontend builds to static files, and the API is a single Node process with one SQLite file.
- Goals that several habits contribute to.
- Reminders, probably through a scheduled job and a notification service.
- Integrations with other services.
- Rate limiting on the sign-in endpoints.
- Keeping AI chat history on the server, so a conversation survives a device change.
- A weekly coaching email.
- Automated browser tests for the web app.
