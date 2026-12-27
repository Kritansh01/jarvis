# Jarvis

Personal AI assistant: a spoken 7:00 AM briefing, goals, routines and reminders.
Supabase (PostgreSQL + Edge Functions) and ElevenLabs, called from an iPhone Shortcut.

**New session? Read [HANDOFF.md](HANDOFF.md) first**, then [CLAUDE.md](CLAUDE.md) for the full requirements.

## Check everything locally (PowerShell, no Docker needed)

```powershell
npm.cmd install
npm.cmd --prefix web install
npm.cmd test
```

This type-checks and lints the voice function, runs the real migration in an in-process
PostgreSQL, and tests the function with fake services. It uses no ElevenLabs credits.

## Layout

- `supabase/migrations/`: database schema. Change it only by adding a migration.
- `supabase/functions/speak/`: text in, MP3 out. `handler.ts` holds the logic.
- `supabase/functions/_shared/`: login check used by every function.
- `supabase/functions/.env.example`: names of the secrets and limits.
- `scripts/set-secrets.ps1`: masked window for the ElevenLabs key.
- `scripts/new-token.ps1`: makes a new Jarvis token and saves it encrypted on this PC.
- `scripts/set-ai-keys.ps1`: saves the OpenAI and Gemini keys for Ask Jarvis.
- `scripts/test-ask.ps1`: asks the live Ask Jarvis one question (uses a little OpenAI credit).
- `scripts/test-speak.ps1`: plays the live voice (uses credits).
- `web/`: the dashboard (React, TypeScript, Vite). Start it with `npm.cmd run web`.
- `tests/`: migration and Row Level Security tests.
