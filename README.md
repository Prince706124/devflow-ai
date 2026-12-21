# DevFlow AI

An AI developer assistant for your GitHub repositories. It indexes the code, answers questions about it, investigates bugs, proposes a patch, tests it in Docker and opens a pull request. A human approves every patch, and nothing is ever merged automatically.

## Architecture

A modular monolith with two npm workspaces (`frontend/`: React, Vite, Tailwind; `backend/`: Express 5, TypeScript).

```mermaid
flowchart LR
  U[Browser] -->|REST + session cookie| API[Express API]
  API --> DB[(PostgreSQL + pgvector)]
  API -->|GitHub App token| GH[GitHub]
  API -->|LangChain| LLM[Gemini / Ollama]
  API -->|offline containers| D[Docker sandbox]
  GH -->|push webhook, optional| API
```

```mermaid
flowchart TD
  Q[Chat message] --> I{Intent}
  I -->|question| A[Hybrid RAG → answer with sources]
  I -->|problem| B[Hybrid RAG → analysis]
  I -->|change| G[LangGraph agent]
  G --> R[retrieve] --> De[decide] -->|read/search ≤2| De
  De --> E[edit: exact search/replace] --> T[run tests in Docker]
  T -->|fail ≤3 tries| E
  T -->|pass| H[human approval] --> P[pull request on a new branch]
```

Modules: `auth` (GitHub OAuth with PKCE, hashed session tokens), `github` (App installation, repositories, webhooks), `analysis` (Tree-sitter indexing, hybrid search, agent, sandbox, pull requests).

Everything happens in one chat per repository: ask a question, describe a problem (or pick a GitHub issue), then say "make the changes".

## The agent

A change request runs a **LangGraph** state machine (`modules/analysis/agent.graph.ts`):

```
retrieve → decide ⇄ use_tool (search_code, read_file; at most 2)
              ↓
            edit ──→ run_tests ──→ pending approval
              ↑__________|   failed edit or failing test, at most 3 attempts
```

- **RAG:** code is chunked with Tree-sitter, embedded, stored in pgvector and retrieved by combined keyword and vector ranking.
- **LangChain:** chat model and embeddings (`config/llm.ts`), prompt templates, structured output and tools.
- **Agentic loop:** the model chooses the next tool, and failing test output is fed back to it. Tool choice uses structured output because small local models don't emit native tool calls.
- **Human in the loop:** tests run in the sandbox automatically, but nothing reaches GitHub until you accept and create the pull request.
- **Terminal:** run commands against the current code or a proposed change in a throwaway, offline Docker container (`POST /api/analysis/repositories/:id/terminal`).

**Models.** The default is Google Gemini's free tier through its OpenAI-compatible API (`gemini-3.5-flash-lite` and `gemini-embedding-2`). Free-tier content is used by Google to improve its products, so don't index private code with it. For a fully local setup, install [Ollama](https://ollama.com), run `ollama pull qwen2.5-coder:7b`, `ollama create qwen2.5-coder:7b-cpu -f ollama-cpu/Modelfile` and `ollama pull nomic-embed-text`, then use the Ollama lines in `backend/.env.example`.

## Evaluation

`npm run eval -w backend` (set `EVAL_RUNS=3` to repeat) runs the agent on 12 small broken JavaScript projects in `backend/eval/fixtures`: 10 bugs, including two spread over several files, and 2 requests for new code. Each project has failing tests that the agent must make pass in the Docker sandbox. Editing an existing test counts as a failure. Retrieval is simplified here (keyword match), so this measures the edit, test and retry loop, not RAG.

| Run (`gemini-3.5-flash-lite`) | Result |
|---|---|
| First run | 10 of 12 solved. It edited a test instead of fixing the code once, and could not create a new file |
| After fixes (new-file support, "don't edit tests" rule, one unclear task description reworded) | 25 of 25 tasks solved (23 on the first attempt) |

The second row covers 25 tasks over three runs. Another 11 were not run because the free Gemini quota ran out. Averages per task: 11 s, 2 model calls, about 1,200 tokens. The tasks are small and written by the author, so treat them as a regression suite, not a benchmark such as SWE-bench. Raw results are in `backend/eval/results*.json`.

Every agent run in the app also records its duration, model calls, tokens and attempts, shown on the change card.

## Setup

Needs Node 22, Docker, a PostgreSQL database with the `vector` extension (Neon has it) and a free [Gemini API key](https://aistudio.google.com/apikey). No model has to be installed.

```bash
npm install
docker pull node:22-alpine

cd backend
npx prisma migrate deploy
npx prisma generate
```

Create `backend/.env` from `backend/.env.example` and add:

| Variable | Value |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | Pooled and direct PostgreSQL URLs |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL` | OAuth app; callback `http://localhost:4000/api/auth/github/callback` |
| `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY_PATH` | GitHub App |
| `AUTH_COOKIE_SECRET` | Random string, 32+ characters |
| `OPENAI_API_KEY` | Gemini API key. `OPENAI_BASE_URL` and `OPENAI_MODEL` default to Gemini |

Create `frontend/.env` with `VITE_API_URL=http://localhost:4000/api`.

```bash
npm run dev -w backend     # http://localhost:4000
npm run dev -w frontend    # http://localhost:5173
```

## GitHub App permissions

| Permission | Level | Needed for |
|---|---|---|
| Metadata, Issues | Read | Repository list, investigation |
| Contents | Read and write | Indexing, patch branches |
| Pull requests | Read and write | Opening pull requests |

After changing permissions, accept the request on the installation page.

### Webhooks (optional)

Set the App's webhook URL to `https://<host>/api/github/webhooks` (for local use, a tunnel such as smee.io), set the same secret as `GITHUB_WEBHOOK_SECRET`, and subscribe to **Push** and **Pull request**. The assistant already re-indexes on your next message when the default branch has changed; webhooks do it as soon as you push, and pull request events update their status.

## Checks

```bash
npm test -w backend        # database, GitHub and model are stubbed; Docker test skips without Docker
npm run typecheck -w backend
npm run build -w frontend
```

## Security

- Every repository request checks that the signed-in user owns it.
- Repository code, issues and stack traces are treated as untrusted input to the model. The model can only propose exact edits to files it was shown.
- Tests run as a non-root user with no capabilities, no host mounts, and CPU, memory, process and time limits. Network is on only for `npm install`, with install scripts disabled. Containers are not a perfect boundary: do not expose this to untrusted users without stronger isolation such as VMs.
- Webhooks are verified with HMAC-SHA256.

## Deployment (Render + Vercel)

The API runs on Render (`render.yaml`) and the web app on Vercel (`vercel.json`). Vercel forwards `/api/*` to Render, so the browser only talks to one site and the `SameSite=Lax` session cookie works.

1. Push the repository to GitHub (never commit `.env` or the private key; both are ignored).
2. **Render:** New → Blueprint → pick the repository. Fill in the variables marked `sync: false` (see `backend/.env.example`) and add the GitHub App private key as a **Secret File** named `github-app.pem`. Note the service URL.
3. Put that URL into `vercel.json` (replace `REPLACE-WITH-YOUR-RENDER-URL`) and push.
4. **Vercel:** Add New Project → pick the repository. No settings are needed, `vercel.json` has them. Note the site URL.
5. On Render set `FRONTEND_URL` to the Vercel URL and `GITHUB_CALLBACK_URL` to `https://<vercel-url>/api/auth/github/callback`.
6. In GitHub (OAuth app and GitHub App) set the callback URL to that same value.

Limits of this setup: Render has no Docker, so the agent still edits code but cannot run tests, and the terminal is unavailable. Run the backend on a VPS with Docker for the full feature set. The free Render service sleeps after 15 minutes without traffic, so the first request takes about a minute.

## Limitations

- JavaScript and TypeScript only.
- Indexes up to 200 source files per repository.
- Free API tiers have request limits, and models can be wrong. Review every diff.
- Test runs and re-indexing run inside the API process. Move them to a queue (BullMQ) before running more than one instance.
