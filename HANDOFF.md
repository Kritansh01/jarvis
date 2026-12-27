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
| Migrations on Supabase | All eight applied and verified 2026-12-27 (RLS on every table, no anonymous access) |
| Secrets | The 3 `ELEVENLABS_*` secrets are set (values never seen by Claude); the old static token is deleted |
| `speak` deployed | Done 2026-12-27; rejects missing and wrong tokens |
| Real ElevenLabs audio | Works: HTTP 200, `audio/mpeg`, played on the PC 2026-12-27 |
| Milestone 1: user login, profiles, device tokens, per-user limits | Live and tested 2026-12-27; the owner has logged in |
| Registration | Open since 2026-12-27, the user's choice after hearing the risk. New users get the free device voice; ElevenLabs only after the owner approves. Confirmation emails to other people need SMTP, which is not set up |
| Dashboard (`web/`) | Built and tested against a local stand-in with the real migrations. Main way to use it on the iPhone: Home Screen, from https://kritansh01.github.io/jarvis/. The user first refused hosting, then agreed on 2026-12-27. Pages was switched on the same day; the live login page was checked. No test on a real iPhone yet |
| iPhone app (`ios-app/`, `.github/workflows/ios.yml`) | Workflow added 2026-12-27; see 5b |
| Ask Jarvis (`ask` function, Ask page) | Deployed 2026-12-27, tested only with fake AI answers. The OpenAI key is saved, but its account has no API credit (`credit_balance_exhausted`): the user has ChatGPT Go, which does not cover the API. After credit is added, run `scripts/test-ask.ps1`. No Gemini key yet |
| Morning briefing (`briefing` function) | Deployed 2026-12-27; see 4c. The Shortcut on the user's iPhone is not confirmed yet |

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
- Secrets: `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID`.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` come from Supabase itself.
- Limits, in characters: 1000 per request, 1500 per day for each user, 15000 per month in total (`SPEAK_*` variables).
  Reservations are not refunded if ElevenLabs fails.
- If the ElevenLabs account is shared with Katha Sanskar, both use the same monthly credits.
  Check the remaining credits before raising a limit.
- An encrypted copy of the Jarvis token is in `.local/` (gitignored, readable only by the user's Windows account); `test-speak.ps1` uses it.
- The ElevenLabs key starts with `sk_`; the key ID from the dashboard list does not work.

## 4a. Ask Jarvis

- `POST /functions/v1/ask` with `{ "question", "chat_id" }`, same tokens as `speak`. Answers `{ "answer", "chat_id" }`.
  Without a `chat_id` it starts a new chat.
- What the user wants: to use Jarvis instead of ChatGPT all day (job change, gym, diet, health, daily review), with
  separate named chats, one shared memory, and plans that become routines in the app.
- Chats are in `chats` and `chat_turns` (newest 300 turns each; the last 12 go to the AI). Facts are in `jarvis_memory`
  and shared by all chats. The AI replies in JSON (`reply.ts` checks it) with an answer, a title, suggested routines
  and goals, and new facts. Facts are saved at once; routines and goals only when the user taps Save.
- ChatGPT history cannot be read by an app. "About me" gives a request to paste into ChatGPT and saves its answer.
- The user's decision (2026-12-27): the owner's questions go to the OpenAI API, everyone else's to Gemini.
  There is no fallback from one to the other, so the owner's data never reaches Gemini.
- Secrets: `OPENAI_API_KEY`, `GEMINI_API_KEY`; optional `OPENAI_MODEL` (default `gpt-6-luna`) and `GEMINI_MODEL`
  (default `gemini-3.5-flash-lite`).
- The free Gemini tier may use and review what it gets, and its terms say not to send personal information. So
  users must agree on the Ask page first (`profiles.ai_consent`, checked in the database). Consider paid Gemini.
- 100 questions per user per day (`ai_usage`).
- "Connect ChatGPT" (each user's own plan) is what the user wants. On 2026-12-27 OpenAI allowed it only for open-source or
  local apps with a 127.0.0.1 login; hosted apps need approval: https://openai.com/form/sign-in-with-chatgpt-interest/

## 4b. Jarvis inside ChatGPT

- The user has ChatGPT Go, which offers "Add custom MCP server" (seen 2026-12-27). So they can plan in ChatGPT, with its own
  history and without API credit, and save into Jarvis. ChatGPT cannot give its chats to Jarvis.
- `mcp` function: get_plan, save_plan, change_routine, mark_done, remember. No delete on purpose. SQL: `app_tool`.
- Login: Supabase's OAuth server (beta, on since 2026-12-27 with the user's OK) with dynamic registration, `[auth.oauth_server]` in `supabase/config.toml`.
  The web app is the permission page (`Connect.tsx`, `?authorization_id=`) and accepts only chatgpt.com.
- OAuth tokens would have the user's full access. `refuse_connected_apps` (PostgREST pre-request) blocks them in the REST API,
  and `userIdFor` blocks them in `speak` and `ask`. Keep both when adding functions.
- Works live since 2026-12-27: the user connected ChatGPT on the web and saved routines and goals from it.
- OpenAI's page says to use ChatGPT on the web for this; the ChatGPT phone app is untested.
- This makes OpenAI API credit optional: it is needed only for the Ask page inside Jarvis.

## 4c. Morning briefing

- `GET /functions/v1/briefing` returns today's briefing as MP3 (ElevenLabs, about 200 to 400 credits a day);
  `?text=1` returns text for the iPhone's own voice, which is what users without voice approval get.
- The text comes from saved data only (`briefing` in `web/src/day.ts`, shared by the app and the function). No AI, no calendar or email yet.
- Settings, "Briefing on iPhone" makes a `jv_` key with scope `briefing`: it works for nothing else, can be replaced or
  removed, and only its hash is stored. The Shortcut decides the time, so `profiles.briefing_time` is unused.
- Test from the PC: `scripts/test-speak.ps1 -Briefing`.

## 5. Next steps

1. ~~Create the GitHub repo and push `main`~~ done.
2. ~~Create the Supabase project, log in, link the CLI~~ done.
3. ~~Apply the migration, set the secrets, deploy `speak`~~ done. Real audio tested. Milestone 0 is complete.
4. ~~Milestone 1~~ done. A web session login is covered by local tests only; try it live with the dashboard.
5. Milestones 2 and 3 are one piece of work: the dashboard in `web/` uses Supabase's own REST API,
   which the RLS rules protect, so there is no separate goals and routines backend.
   `.github/workflows/pages.yml` publishes it on every push that touches `web/`. The `.ipa` (5b) is the alternative.
6. Milestone 4: done on the server (4c). Left: test the Shortcut on the iPhone, locked and unlocked.
   Next is milestone 5, reminders and the night review.
7. Later: a room device with a microphone and speaker (the user's idea, 2026-12-27). It would use its own
   device token. Unlike an iPhone web app, it can ring alarms and listen for a wake word.

## 5a. Dashboard notes

- `npm.cmd run web` starts it on http://localhost:5173 against the live project.
- The Supabase URL and publishable key in `web/src/api.ts` are public by design. Secret keys never go in `web/`.
- All app text is in English (the user asked for it). What Jarvis says follows `briefing_language`.
- "Hear today's plan" reads out only saved data. By default it uses the free voice of the user's own device
  (`web/src/freeVoice.ts`). The "Premium voice" switch asks for ElevenLabs, which uses credits on every tap.
- `profiles.premium_voice` is the user's switch, `voice_approved` the owner's answer. The owner approves,
  declines or removes under Settings, "Premium voice requests". Users cannot set `voice_approved` or `is_owner`.
  A request shows up in the owner's app; no email or notification is sent.
- "Create account" needs a confirmed email.
- Each user can have at most 200 goals, 200 routines, 1000 memories and 20000 progress rows.
- To close registration again: `enable_signup = false` in `supabase/config.toml`, then `supabase config push --remote`.
- Testing against a stand-in server: use another port, never the preview the user logs in on.
- A web app cannot ring an alarm or listen while it is closed. Do not promise either.

## 5b. iPhone app

- `ios-app/` wraps `web/dist` with Capacitor. The Xcode project is generated on every run, so it is not in Git.
- Each push that touches `web/` or `ios-app/` builds an unsigned `Jarvis.ipa` on a GitHub Mac runner. It is an artifact
  of the run (sign-in needed, kept 30 days), under Actions, "Build iPhone app".
- The user installs it from Windows with Sideloadly, which signs it with their Apple ID. With a free Apple ID it works
  for 7 days and must then be installed again. Never ask for the Apple password.

## 6. References

- `ahmadjaved18/jarvis` (MIT): React UI ideas. Its assistant logic is an n8n workflow that is not in the repo.
  Keep the MIT notice if any code is copied.
- `judejulius/jarvis` (GPL-3.0, Android/Kotlin): feature ideas only. Do not copy code.

No code from either has been used.

## 7. Git

- Commit as `-c user.name="Claude" -c user.email="noreply@anthropic.com"`.
- Never commit `.env` files or audio.
- The repo is public: never write personal data here (emails, calendar, goals, routines, account IDs). It belongs in the database.
