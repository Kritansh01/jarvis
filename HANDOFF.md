# Jarvis: project handoff (read this first)

State as of 2026-12-27, for a new Claude session that continues this project.
Talk to the user in simple Hinglish (Roman script), step by step. `CLAUDE.md` has the full requirements.
Update this file whenever the state changes.

## 1. Where things stand

| Item | State |
|---|---|
| Local repo with schema, `speak` function and tests | Done, `npm.cmd test` passes |
| GitHub repo `Kritansh01/jarvis` | Created, **public** by the user's choice (2026-12-27) |
| Supabase project `Jarvis` | Created and CLI linked; Free plan expected; region Ireland (eu-west-1), kept by the user's choice |
| Migration `20261227000100` on Supabase | Applied and verified 2026-12-27 (5 tables, RLS on, no anonymous access) |
| Secrets | All 4 set 2026-12-27 through `scripts/set-secrets.ps1` (values never seen by Claude) |
| `speak` deployed | Done 2026-12-27; rejects missing and wrong tokens |
| Real ElevenLabs audio | Works: HTTP 200, `audio/mpeg`, played on the PC 2026-12-27 |
| Milestone 1 code: user login, profiles, device tokens, per-user limits | Written and tested locally, **not live yet** (see section 5) |
| iPhone Shortcut | Not done |

The starter files that `CLAUDE.md` section 3 expects were not on the user's machine,
so this starter was written from scratch on 2026-12-27.

## 2. Rules

1. Never ask for API keys, passwords or tokens in chat. Open a masked window instead: `scripts/set-secrets.ps1` for ElevenLabs, `scripts/new-token.ps1` for the Jarvis token.
2. Ask before sending email, deleting data or changing calendar events.
3. Never invent events, emails or progress. Label sample data as sample.
4. Do not say something is deployed or tested unless it was run and seen to work.

## 3. What follows the Katha Sanskar repo, and what differs

The user asked for the same kind of setup as `Kritansh01/katha-reels`.

- Same: one GitHub repo, `HANDOFF.md` as the memory between sessions, small commits on `main`,
  ElevenLabs voice, secrets kept outside the repo.
- Different: Jarvis runs on Supabase
  so that the iPhone can call it at 7:00 AM; Katha runs inside scheduled Claude sessions.

## 4. Voice function

- `POST /functions/v1/speak` with `{ "text": "..." }` and `Authorization: Bearer <token>`.
- Two kinds of token (`supabase/functions/_shared/auth.ts`): a Supabase Auth session, for the web app,
  or a device token `jv_...`, for things that cannot log in, such as the iPhone Shortcut.
  Device tokens belong to one user, can be revoked, and are stored only as a hash in `device_tokens`.
- Until milestone 1 goes live, the deployed version still uses the static `JARVIS_SPEAK_TOKEN`.
- Secrets: `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID`.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` come from Supabase itself.
- Limits, in characters: 1000 per request, 1500 per day for each user, 15000 per month in total (`SPEAK_*` variables).
  Reservations are not refunded if ElevenLabs fails.
- If the ElevenLabs account is shared with Katha Sanskar, both use the same monthly credits.
  Check the remaining credits before raising a limit.
- An encrypted copy of the Jarvis token is in `.local/` (gitignored, readable only by the user's Windows account); `test-speak.ps1` uses it.
- The ElevenLabs key starts with `sk_`; the key ID from the dashboard list does not work.

## 5. Next steps

1. ~~Create the GitHub repo and push `main`~~ done.
2. ~~Create the Supabase project, log in, link the CLI~~ done.
3. ~~Apply the migration, set the secrets, deploy `speak`~~ done. Real audio tested. Milestone 0 is complete.
4. Milestone 1, in this order:
   1. The user creates their own login in the dashboard (Authentication, Users, Add user).
   2. `supabase db push --remote`, then `supabase functions deploy speak`.
   3. `supabase config push`, which turns off public sign-ups. Check `config diff` first.
   4. `scripts/new-token.ps1`, then `scripts/test-speak.ps1`.
   5. Remove the unused `JARVIS_SPEAK_TOKEN` secret.
5. Milestone 2: goals and routines API.

## 6. References

- `ahmadjaved18/jarvis` (MIT): React UI ideas. Its assistant logic is an n8n workflow that is not in the repo.
  Keep the MIT notice if any code is copied.
- `judejulius/jarvis` (GPL-3.0, Android/Kotlin): feature ideas only. Do not copy code.

No code from either has been used.

## 7. Git

- Commit as `-c user.name="Claude" -c user.email="noreply@anthropic.com"`.
- Never commit `.env` files or audio.
- The repo is public: never write personal data here (emails, calendar, goals, routines, account IDs). It belongs in the database.
