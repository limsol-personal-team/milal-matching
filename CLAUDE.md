# Milal App — Agent Context

Internal ops app for the Milal ministry: tracks **volunteers**, **Milal friends** (the people volunteers
serve), daily **volunteer ↔ friend matching**, and **volunteer service hours** (QR check-in on Saturdays,
manual entry, emailed PDF hour reports).

- `client/` — React 18 + TypeScript SPA (create-react-app), MUI (primary) + a little antd. See `client/CLAUDE.md`.
- `server/` — Django 3.2 + DRF REST API, Postgres (prod) / SQLite (dev), Redis cache. See `server/CLAUDE.md`.
- `docs/agent/` — deeper reference: `architecture.md` (flows, auth, deploy), `api.md` (endpoint ↔ client function contract).
- `docs/infrastructure.md` — AWS inventory, system diagram (Mermaid), costs. `infra/` — CDK app + `infra/CLAUDE.md` rules + runbook.
- `notes/DesignDoc.md` — original product requirements (historical).
- `.claude/commands/` — project slash commands (`/prod-shell-setup`, `/query-recent-checkins`, `/sync-agent-docs`).

## Run locally

```bash
./start_local.sh     # Redis + Django (:8000) + React (:3000), loads server/.env, forces PROD_ENV=false
./start_server.sh    # Redis + Django only
./start_client.sh    # React only
```

Fresh machine / empty DB: from `server/`, `python manage.py migrate && python manage.py seed_dev_data --today`
(sample volunteers, friends, emails, hours, match history; refuses to run against prod).

The venv lives at the **repo root** (`venv/`), not `server/venv`. The React dev server proxies `/api/*` to
`127.0.0.1:8000` (`client/package.json` → `proxy`).

## Safety rules (read before running anything against data)

- `PROD_ENV=true` switches Django to the **production Postgres DB** (`server/server/settings.py`, bottom).
  Never set it unless the user explicitly asks for a prod query/operation. Prefer read-only queries; confirm
  before any write, delete, migration, or email-sending command against prod.
- Management commands like `send_milal_camp_report`, the `send_volunteer_report` endpoint, and the announcement
  `send_now` / `send_test` / `trigger` endpoints **send real email** (`send_now` goes to the whole Google Group).
  Use `--dry-run` where available and confirm recipients first.
- Never commit `.env*`, `.envShell`, `utils/credentials.json`, or `*.sqlite3`.
- Deploys (`deploy_scripts/*.js`; server → App Runner auto-deploys from ECR, client → S3 + CloudFront) are
  outward-facing — only on explicit request. Deploy the server before the client.

## Conventions

- Python: `black` via pre-commit (`server/.pre-commit-config.yaml`). Client: prettier via lint-staged.
- Model change → `python manage.py makemigrations` (from `server/`) and commit the migration.
- Every new endpoint needs a matching helper in `client/src/utils/serverFunctions.tsx` — components never call axios directly.
- Enumerations duplicated across the stack must be changed together (see "Cross-stack sync points" in `docs/agent/api.md`).
- No automated tests exist yet (`*/tests.py` are empty). Verify by running the app / `manage.py shell`; say so when you couldn't verify.

## Keeping these docs current (required)

These files are the fast-start context for every session, so stale docs are bugs. **In the same change** that you:

| You changed…                                         | Update                                   |
|------------------------------------------------------|------------------------------------------|
| a model / field / migration                          | `server/CLAUDE.md` → Data model          |
| an endpoint, action, permission, or filter           | `docs/agent/api.md` (+ `server/CLAUDE.md` if behavior is notable) |
| a `serverFunctions.tsx` helper                       | `docs/agent/api.md`                      |
| a route, page, nav item, or major component          | `client/CLAUDE.md`                       |
| a management command                                 | `server/CLAUDE.md` → Management commands (and root `README.md`) |
| env vars, deploy, infra, auth flow                   | `docs/agent/architecture.md` (+ `docs/infrastructure.md` for AWS resources) |
| discovered a non-obvious gotcha                      | the "Gotchas" section of the closest doc |

Keep entries terse — describe *what exists and why it's surprising*, not code that's easy to read directly.
Then bump the `Last synced` line at the bottom of each file you touched. To catch drift in bulk, run
`/sync-agent-docs`.

_Last synced: eaeed1a (2026-11-21)_
