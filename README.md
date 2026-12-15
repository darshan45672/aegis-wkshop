# AEGIS

Industrial asset monitoring for the Doombot forge: the app every team builds in the PROJECT AEGIS workshop.

- **Day 1:** a dashboard with three views (control room, maintenance, Doom's command), live machine data, alerts and repairs.
- **Day 2:** a sensor **engine** that pushes data, a **pipeline** that cleans it, **Gemini** wrapped in a **harness**, a **knowledge graph** that explains *why*, and **self-learning** from engineer feedback.

Built with **Next.js 16**, **shadcn/ui**, **PostgreSQL in Podman** and **Google Gemini**.

---

## 0 · Before you start

You need **Node.js 22.13+**, **Podman** and a free **Gemini API key** from https://aistudio.google.com/apikey

```bash
node --version          # v22.13 or newer
podman --version        # 5.x
podman machine start    # Windows and macOS only
```

## 1 · Get the code and install

```bash
git clone https://github.com/darshan45672/aegis-wkshop.git
cd aegis-wkshop
npm install
```

## 2 · Start the database (PostgreSQL in Podman) and fill it

```bash
npm run setup           # starts the aegis-db container and seeds 40 machines, history, the knowledge graph
```

## 3 · Add your Gemini key

Create a file called `.env.local` in the project folder (it is in `.gitignore`: **never commit a key**):

```bash
# Windows PowerShell
Set-Content .env.local "GEMINI_API_KEY=paste-your-key-here`nGEMINI_MODEL=gemini-2.5-flash"

# macOS / Linux / Git Bash
printf "GEMINI_API_KEY=paste-your-key-here\nGEMINI_MODEL=gemini-2.5-flash\n" > .env.local
```

## 4 · Run it: two terminals

```bash
# Terminal 1: the sensor engine (40 machines, a reading every 2 s)
npm run engine

# Terminal 2: the dashboard
npm run dev
```

Open **http://localhost:3000**. Three views, in the sidebar:

| View | URL | Who | What it shows |
|---|---|---|---|
| Control room | `/control-room` | Ravi, supervisor | Alert banner, KPIs, live chart, Line 7, all 40 machines, **AI approvals** |
| Maintenance | `/maintenance?key=forge` | Asha, engineer | Work queue, live chart, **AI finding** with Real fault / False alarm, repairs |
| Doom's command | `/command` | Doom, owner | Verdict, cost, **knowledge graph**, **Ask AEGIS**, agent charter, learning, **every Gemini call** |

`?key=forge` lets that browser start and close repairs (only engineers act).

## 5 · Make something happen (scenarios)

In a third terminal, while the engine runs:

```bash
npm run scenario -- drift     # Press 12's bearing wears: slow climb. AI flags it before 80 °C
npm run scenario -- spike     # Press 7 sends one bad reading: the pipeline smooths it, no alarm
npm run scenario -- swap      # Press 3 gets a new sensor reading 4.5 °C high
npm run scenario -- dropout   # Conveyor 3 stops sending: flagged offline, not failed
npm run scenario -- normal    # back to normal
npm run scenario -- reset     # wipe alerts, jobs, AI history and learning: start of the day
```

**The demo, in 3 minutes:** `drift` → watch Press 12's z-score climb on the control room → about 90 s later the amber **EARLY WARNING** and a Gemini finding appear (cause from the knowledge graph, Press 9 named as also at risk) → the AI drafted a repair on its own, and **slow machine** waits for Ravi's approval → in Maintenance, Asha taps **Real fault** or **False alarm** → Doom's view shows the learned alarm level and every Gemini call.

---

## How it works (Day 2 map)

```
scripts/engine.mjs      ENGINE      pretends to be the sensors: writes readings to PostgreSQL every 2 s
lib/ai/pipeline.ts      PIPELINE    data checks (gaps, impossible values), rolling median, z-score, rate of change
                        DETECTOR    z above the machine's alarm level for 3 readings in a row = drift
lib/ai/graph.ts         GRAPH       knowledge graph in two tables; a recursive query finds the WHY and who's next
lib/ai/gemini.ts        MODEL       one function: ask Gemini for JSON (server only, key from .env.local)
lib/ai/harness.ts       HARNESS     prompt with features + graph facts + past lessons
                                    → validate the JSON (bad answers are rejected)
                                    → fallback to a rule-based answer if Gemini is slow, down or over budget
                                    → the agent charter decides: alone / ask a human / never
                                    → log every call (evaluation and monitoring)
                        LEARNING    Real fault / False alarm moves that machine's alarm level, only within z 2.5 to 4
```

| Mission | Where it lives |
|---|---|
| 06 Industrial AI: detect vs predict | `lib/ai/pipeline.ts` (z-score, drift) |
| 07 The harness: pipeline, guardrails, evaluation | `lib/ai/pipeline.ts`, `lib/ai/harness.ts`, the **AI harness** table on `/command` |
| 08 Agents and knowledge graphs | `CHARTER` in `lib/ai/harness.ts`, `lib/ai/graph.ts`, approvals on `/control-room`, learning on `/command` |
| 09 Build and deploy | everything above, plus the `Containerfile` |

### The agent charter (enforced in code, not in the prompt)

| Action | Rule |
|---|---|
| notify engineer, draft repair job, reserve part | **alone** |
| slow machine | **ask a human** (Ravi approves on the control room) |
| change limit, disable monitoring | **never** (blocked and logged) |

### Database tables (Day 2)

`engine_state` · `thresholds` (learned alarm levels) · `kg_nodes`, `kg_edges` (the graph) · `ai_calls` (every Gemini call) · `insights` (findings + engineer feedback) · `ai_actions` (what the agent did, checked against the charter)

---

## Build it yourself: step by step

Starting from an empty folder, this is how the app above was made. Copy each file from this repo as you reach it.

```bash
# 1. Next.js app
npx create-next-app@latest aegis --ts --tailwind --eslint --app --no-src-dir --import-alias "@/*"
cd aegis

# 2. shadcn/ui and the dashboard components
npx shadcn@latest init --defaults
npx shadcn@latest add sidebar card chart badge table separator tabs progress tooltip avatar scroll-area skeleton sheet input

# 3. Database driver and Gemini SDK
npm install pg @google/genai
npm install -D @types/pg

# 4. Database in Podman
podman run -d --name aegis-db -e POSTGRES_USER=aegis -e POSTGRES_PASSWORD=aegis -e POSTGRES_DB=aegis -p 5432:5432 docker.io/library/postgres:17-alpine
```

Then add the code in this order (each step runs on its own):

| Step | Copy these files | Check |
|---|---|---|
| 1 Data | `scripts/seed.mjs`, `lib/db.ts` → `node scripts/seed.mjs` | `✓ seeded 40 machines` |
| 2 Engine | `scripts/engine.mjs`, `scripts/scenario.mjs` → `node scripts/engine.mjs` | ticks every 2 s |
| 3 Day 1 logic and API | `lib/rules.ts`, `lib/forge.ts`, `lib/auth.ts`, `lib/http.ts`, `app/api/*` | `/api/state` returns JSON |
| 4 Dashboard | `app/(dash)/*`, `app/components/dash/*`, `app/components/ui.tsx`, `use-key.ts`, `use-forge.ts` | three views in the sidebar |
| 5 Pipeline and detector | `lib/ai/pipeline.ts`, `lib/detect.ts` | `/api/ai` shows z per machine |
| 6 Knowledge graph | `lib/ai/graph.ts`, `app/api/graph` | the graph on `/command` |
| 7 Gemini harness | `lib/ai/gemini.ts`, `lib/ai/harness.ts`, `app/api/ai/*`, `.env.local` | `scenario drift` → a Gemini finding |
| 8 Learning and approvals | feedback and approval buttons (already in the views) | Real fault / False alarm moves z on `/command` |

### Useful commands

| Command | What it does |
|---|---|
| `npm run db:up` / `db:down` / `db:reset` | Start / stop / delete the database container |
| `npm run db:seed` | Rebuild the data from scratch |
| `npm run engine` | Start the sensor engine |
| `npm run scenario -- <name>` | drift, spike, swap, dropout, normal, reset |
| `npm test` | Acceptance tests (rules and the z-score detector) |
| `npm run build && npm start` | Production build |
| `npm run container:build` / `container:run` | Run AEGIS itself in a container (Mission 09) |

**If something fails:** database errors → `npm run db:up` (or `podman machine start`). Engine shows `offline` in the sidebar → start `npm run engine`. Sidebar says *Gemini: no key* → check `.env.local` and restart `npm run dev`. Gemini errors appear in the AI harness table on `/command`; AEGIS falls back to rule-based findings and keeps working.
