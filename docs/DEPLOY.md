# Setup and deployment

Three free accounts: **Supabase** (database, login, images), **Groq** (LLM), **Render** (hosting).

## 1. Supabase

1. Go to <https://supabase.com>, create a project. Pick a region close to Pakistan (for example Mumbai or Singapore). Save the database password.
2. **Keys.** Open Project Settings > API Keys and copy:
   - Project URL → `SUPABASE_URL`
   - Publishable key (`sb_publishable_...`) → `SUPABASE_PUBLISHABLE_KEY`
   - Secret key (`sb_secret_...`) → `SUPABASE_SECRET_KEY`. Keep this one private.
3. **Database URL.** Click **Connect** at the top of the dashboard, choose **Session pooler**, copy the URI and put your password in it → `DATABASE_URL`.
   Use the session pooler, not the "direct connection": Render's free tier has no IPv6, and the direct connection needs it.
4. **Auth redirect URLs.** Authentication > URL Configuration:
   - Site URL: your Render URL, for example `https://shoppilot.onrender.com`
   - Redirect URLs: add `https://shoppilot.onrender.com/**` and `http://localhost:5173/**`
5. **Email confirmation.** It is on by default, which is what a real product should do. Supabase's built-in email sender only allows a few emails per hour. For the demo either confirm your test accounts in advance, or add your own SMTP under Authentication > Emails.
6. **Token signing.** New projects sign logins with asymmetric keys, and the server checks them through Supabase's public keys automatically. Only if your project still uses the legacy JWT secret, copy it from Project Settings > JWT Keys into `SUPABASE_JWT_SECRET`.

You do not need to create tables, the pgvector extension or the storage bucket. The server creates them on first start, and turns on Row Level Security for every table.

## 2. Groq

Create a free key at <https://console.groq.com> → `GROQ_API_KEY`.
The default models are `openai/gpt-oss-120b` for the agents and `openai/gpt-oss-20b` for the router. (`llama-3.3-70b-versatile` was shut down on Groq's free tier in August 2026.)

## 3. Run locally

```bash
cd backend
cp .env.example .env          # paste the values from steps 1 and 2
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173 (calls to /api go to port 8000)
```

Check <http://localhost:8000/api/health>. It should show `"database": "postgres"`, `"storage": "supabase"` and `"llm_configured": true`.

## 4. Deploy on Render

1. Push the project to GitHub (the `.gitignore` keeps `.env` out).
2. On <https://render.com>: New > Blueprint, pick the repo. Render reads `render.yaml`.
3. Fill in `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `GROQ_API_KEY`.
4. Deploy. The Docker build compiles the React app and downloads the embedding model, so the first build takes a few minutes.
5. Put the Render URL into Supabase's Site URL and Redirect URLs (step 1.4).

The free Render plan sleeps after 15 minutes without visits, and the first visit after that takes about a minute. Open the site a few minutes before your demo.

## 5. Install it on a phone

Open the live site in Chrome on Android (or Safari on iPhone) and choose **Add to Home Screen**. ShopPilot opens full screen with its own icon.
