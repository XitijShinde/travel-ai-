# 🌿 Maharashtra Tour Guide — Codeyatri 🌿

*Experience the land of forts, beaches, and divine spirituality. Your journey into the heart of India begins here.*

Built for a Buildathon by team **Codeyatri**. A tourism platform for exploring Maharashtra — interactive maps, an AI travel assistant ("Sahyadri"), an AI itinerary planner with route mapping, and a seasonal travel advisor.

## Table of Contents
- [How it works (pipeline)](#how-it-works-pipeline)
- [Project structure](#project-structure)
- [Setup](#setup)
- [Which API key do I add?](#which-api-key-do-i-add)
- [Running the project](#running-the-project)
- [API reference](#api-reference)
- [Notes on caching, rate limiting, and provider switching](#notes-on-caching-rate-limiting-and-provider-switching)
- [Deployment](#deployment)

## How it works (pipeline)

```
Browser (static HTML/CSS/JS, frontend/)
  │
  │  fetch(`${API_BASE_URL}/...`)   ← API_BASE_URL comes from frontend/config.js
  ▼
Express server (backend/index.js)
  │  - validates input, rate-limits, checks a short-lived cache
  ▼
AI provider adapter (backend/aiProvider.js)
  │  - one of Groq / OpenAI / Gemini, picked by AI_PROVIDER in .env
  ▼
LLM API (chat completion) → text/JSON reply
  │
  ▼
Backend returns { reply } or { explanation } → frontend renders it
```

There are three things the frontend talks to the backend for, all through two endpoints (`POST /chat` and `POST /api/season-explanation`):

1. **AI chatbot ("Sahyadri")** — [chatbot.html](frontend/chatbot.html), and a floating widget on [index.html](frontend/index.html), send the user's message to `POST /chat` with a fixed system prompt that gives the assistant its persona (warm local guide, emoji-heavy, mentions legends/hidden gems). The backend calls the LLM and returns `{ reply }`; the frontend renders multi-day replies as structured day-by-day planner cards instead of raw text.
2. **AI itinerary planner** — [itinerary.html](frontend/itinerary.html) builds a large prompt (city picked from a dropdown, days, season, target language, strict per-day JSON schema) and sends it to `POST /chat`. The backend detects this is a JSON-producing prompt and asks the provider for strict JSON output. The frontend parses the reply, renders detailed Morning/Afternoon/Evening day cards, geocodes each day's stops against the free **OpenStreetMap Nominatim** API (Maharashtra-biased, client-side cached in `localStorage`, with a same-city fallback pin if a specific spot can't be found), and draws each day's real road route in its own color via a direct **OSRM** routing call — rendered with **Leaflet** and a custom legend.
3. **Seasonal advisor** — the seasonal planner section has hardcoded recommended/avoid destinations per season in `script.js`, plus an optional "AI Insight" button that calls `POST /api/season-explanation` for a short LLM-generated explanation.

The backend is provider-agnostic: `aiProvider.js` exposes one `generateCompletion()` function and picks Groq, OpenAI, or Gemini underneath based on the `AI_PROVIDER` env var, so you can swap the AI backend without touching `index.js` or the frontend at all.

## Project structure

```text
Codeyatri/
├── frontend/                    # Static site — open directly or serve with Live Server
│   ├── index.html                # Landing page: hero, category showcase, map, floating chat widget
│   ├── chatbot.html               # "Sahyadri" AI chat UI
│   ├── itinerary.html             # AI itinerary planner + per-day routed map
│   ├── destinations.html, guides.html, beachsection.html, ...  # Category pages
│   ├── style.css
│   ├── config.js                  # API_BASE_URL — the one thing you edit per environment (see Deployment)
│   └── script.js                  # All frontend logic (fetch calls, map rendering, JSON parsing)
├── backend/
│   ├── index.js                   # Express app: routes, validation, rate limiting, caching
│   ├── aiProvider.js              # Groq / OpenAI / Gemini adapter, chosen via AI_PROVIDER
│   ├── package.json
│   ├── .env                       # Your local secrets (never committed — see .gitignore)
│   └── .env.example               # Template showing which vars to set
└── .gitignore
```

## Setup

### Prerequisites
- [Node.js](https://nodejs.org/) 18+ (native `--watch` support is used for the dev script; tested on Node 24)
- An API key for **one** AI provider: Groq (default), OpenAI, or Gemini

### 1. Install backend dependencies
```bash
cd backend
npm install
```

### 2. Configure your `.env`
Copy the template and fill in your key:
```bash
cp .env.example .env
```

`backend/.env` looks like this:
```env
AI_PROVIDER=groq

GROQ_API_KEY=your_groq_api_key_here
OPENAI_API_KEY=your_openai_api_key_here
GEMINI_API_KEY=your_gemini_api_key_here

ALLOWED_ORIGINS=*
PORT=3000
```

You only need to fill in the key that matches `AI_PROVIDER`. The others can stay blank.

## Which API key do I add?

Pick **one** provider and set `AI_PROVIDER` accordingly:

| `AI_PROVIDER` | Key to set | Where to get it | Notes |
|---|---|---|---|
| `groq` (default) | `GROQ_API_KEY` | [console.groq.com/keys](https://console.groq.com/keys) | Free tier, fastest inference. Uses `llama-3.1-8b-instant` by default. Groq keys start with `gsk_` — a key starting with `xai-` is an **xAI/Grok** key, not Groq, and will be rejected. |
| `openai` | `OPENAI_API_KEY` | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) | Uses `gpt-4o-mini` by default. Paid, generally higher quality/better JSON reliability than the default Groq model. |
| `gemini` | `GEMINI_API_KEY` | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) | Uses `gemini-1.5-flash` by default. Free tier available, good speed/quality balance. |

You can override the exact model per provider with `GROQ_MODEL`, `OPENAI_MODEL`, or `GEMINI_MODEL` in `.env` if you want a different one (e.g. `GROQ_MODEL=llama-3.3-70b-versatile` for stronger reasoning at some speed cost).

## Running the project

### Start the backend
```bash
cd backend
npm start          # or: npm run dev   (auto-restarts on file changes)
```
The server starts at `http://localhost:3000`. Check it came up correctly:
```bash
curl http://localhost:3000/health
# {"status":"ok","provider":"groq","model":"llama-3.1-8b-instant"}
```

### Open the frontend
The frontend is plain static HTML/JS with no build step — just open it in a browser:
- Double-click `frontend/index.html`, **or**
- Use the VS Code "Live Server" extension for auto-reload

`frontend/config.js` auto-detects `localhost` and points at `http://localhost:3000`, so no edits are needed for local dev — the backend just needs to be running first.

## API reference

### `POST /chat`
```json
// Request
{ "message": "Tell me about Lonavala", "history": [] }

// Response
{ "reply": "Ah, Lonavala! 🌿 ..." }
```
`history` is optional (array of `{ role: "user" | "assistant", content: string }`) for future multi-turn conversations — the current frontend doesn't send it, so every message is treated as a fresh conversation.

### `POST /api/season-explanation`
```json
// Request
{ "season": "monsoon" }

// Response
{ "explanation": "Monsoon transforms the Sahyadris into ..." }
```

### `GET /health`
Returns the active provider/model — useful for confirming your `.env` is configured correctly.

## Notes on caching, rate limiting, and provider switching

- **Caching:** identical requests (same message/season) are cached in-memory for 10 minutes, so repeated itinerary requests or season lookups return instantly without another AI call.
- **Rate limiting:** each IP is capped at 60 requests per 15 minutes on `/chat` and `/api/season-explanation`, to protect your API quota from abuse.
- **Switching providers:** change `AI_PROVIDER` in `.env`, restart the backend — no code changes needed. Useful for comparing chatbot tone or itinerary JSON reliability across Groq/OpenAI/Gemini.
- **Security:** `backend/.env` is gitignored — never commit real API keys. If a key ever ends up in git history, rotate it at the provider's dashboard.

## Deployment

The backend and frontend deploy as two separate services: **backend on Render**, **frontend on Vercel**. Deploy the backend first — you need its URL before the frontend will work.

### 1. Push to GitHub
Both Render and Vercel deploy from a GitHub repo, so commit and push first:
```bash
git push origin main
```

### 2. Backend → Render
1. [dashboard.render.com](https://dashboard.render.com) → **New +** → **Web Service** → connect this repo.
2. Configure:
   - **Root Directory:** `backend`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free is fine to start
3. Add environment variables (Render dashboard → your service → **Environment**) — same variables as `backend/.env`:
   - `AI_PROVIDER` = `groq` (or `openai` / `gemini`)
   - `GROQ_API_KEY` (or `OPENAI_API_KEY` / `GEMINI_API_KEY` — whichever matches `AI_PROVIDER`)
   - `ALLOWED_ORIGINS` — set this **after** step 3 below, once you know your Vercel URL (e.g. `https://your-site.vercel.app`); leave as `*` for now if you want to deploy frontend first and circle back
   - Do **not** set `PORT` — Render injects it automatically and `backend/index.js` already reads `process.env.PORT`
4. Deploy. Once live, copy the service URL from the top of the Render dashboard page (looks like `https://your-service-name.onrender.com`) and confirm it works:
   ```bash
   curl https://your-service-name.onrender.com/health
   ```

> **Free tier note:** Render's free web services spin down after ~15 minutes of inactivity. The first request after idling takes 30–60s to wake back up — that's expected, not a bug.

### 3. Frontend → Vercel
1. [vercel.com/new](https://vercel.com/new) → import this repo.
2. Configure:
   - **Root Directory:** `frontend`
   - **Framework Preset:** Other (it's plain static HTML/CSS/JS, no build step)
   - **Build Command / Output Directory:** leave blank/default — nothing to build
3. Before or right after deploying, edit `frontend/config.js` and replace the placeholder with your real Render URL from step 2:
   ```js
   : "https://your-service-name.onrender.com";
   ```
   Commit, push, and Vercel will auto-redeploy.
4. Once live, note your Vercel URL (e.g. `https://your-site.vercel.app`).

### 4. Lock down CORS (recommended)
Back in Render → your backend service → **Environment**, set:
```
ALLOWED_ORIGINS=https://your-site.vercel.app
```
This restricts the API to your deployed frontend instead of allowing any origin (`*`). Redeploy the backend for it to take effect.

### 5. Verify end-to-end
Open your Vercel URL, try the AI chat widget and the itinerary planner. If a request fails, check:
- Browser console for CORS errors → `ALLOWED_ORIGINS` on Render doesn't match your Vercel URL exactly (scheme + host, no trailing slash).
- `frontend/config.js` still has the placeholder URL instead of your real Render URL.
- Render logs (dashboard → your service → **Logs**) for backend errors, e.g. a missing/invalid API key.

---

<div align="center">
  <i>Crafted with ❤️ by Team Codeyatri for the Buildathon</i>
</div>
