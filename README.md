# Instructions

```bash
# 1. Install dependencies
npm install

# 2. Create your .env and set an API key
cp .env.example .env

# 3. Start in dev mode
npm run start:dev
```

Open <http://localhost:3000> in a browser.

## Architecture

| Layer | Tech |
|-------|------|
| Backend | NestJS (TypeScript) |
| LLM | Groq free tier (default) or Google Gemini — set `LLM_PROVIDER` |
| Persistence | In-memory (tasks & idempotency cache) |
| UI | Static HTML + Tailwind CSS (CDN) |

### API

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/chat` | Send a message -> interpreted -> actions applied |
| `GET`  | `/api/chat/history` | Full chat log |
| `GET`  | `/api/tasks` | Current task list |

### Idempotency

Every incoming message is SHA-256 hashed. Duplicate messages return the cached result without re-calling the LLM.

### Interpreter Contract

The LLM returns structured JSON:

```json
{
  "actions": [
    {
      "type": "create_task | complete_task | attach_detail",
      "targetTaskId": "string | null",
      "title": "string | null",
      "detail": "string | null"
    }
  ],
  "clarification": "string | null"
}
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run start:dev` | Dev server with watch |
| `npm run build` | Compile to `dist/` |
| `npm run start:prod` | Run compiled output |
