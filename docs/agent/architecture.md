# Architecture, Flows & Deploy

## Topology

Full inventory, diagram, and costs: `docs/infrastructure.md`. Infra is CDK in `infra/cdk` (rules in
`infra/CLAUDE.md`).

```
Browser ──► Route 53 milal-app.com ──► CloudFront E2Q5VWMPCNPJIO (CDK MilalEdge)
              ├─ /*     ──► S3 client bucket (React build, private via OAC)
              └─ /api/* ──► App Runner milal-app-server (CDK MilalApp; gunicorn 2×4 threads + in-container redis-server)
                               ──► RDS Postgres milal-app (hand-managed; SG allows 5432)
                               ──► Gmail SMTP (saturdayagape@gmail.com)
Auth0 (tenant = AUTH0_DOMAIN, audience https://milal-app.com) issues RS256 JWTs to the SPA.
```

## Auth flow (admin pages)

1. `/ops/*` → `Auth0Guard` → `withAuthenticationRequired` (Auth0 login redirect, token cached in localStorage).
2. Guard decodes the access token client-side and requires `permissions` to include `admin`.
3. Each API call sends `Authorization: Bearer <token>`; DRF validates via JWKS
   (`SIMPLE_JWT` in `settings.py`, `USER_ID_CLAIM = sub`). Server re-checks `admin` on users endpoints only.

## Saturday QR check-in flow

1. Admin opens `/ops/checkin-qr` → `POST /api/auth/sign_in_token` creates/rotates a token (Redis, 24h).
2. QR encodes `/checkin-auth/<token>`. Volunteer scans → `GET /api/auth/sign_in_check` → redirect to `/checkin`.
3. `SigninForm` posts `{name, email}` to `/api/auth/sign_in_record` → `EmailAccount` get-or-create +
   `saturday_agape` 4.5h record (deduped per day).
4. Staff link unlinked emails to volunteers (or create one) on `/ops/volunteers` → Unlinked emails, or from the
   Matching Today board's "New, set up to match"; linking back-fills hours. Junk emails can be deleted there.

## Matching flow

**Today (default tab, `MatchBoard`)**: one `GET /records/today_board` (polled every 20s) drives the board, split into two
explicitly labeled groups so the perspective never silently flips:
- **Volunteers** (checked in today): "Needs a Milal friend" → tap → bottom-sheet friend picker (suggested chips,
  most times together first, then "Not matched yet", then "Already matched" — no cap on volunteers per friend);
  "New, set up to match" creates a Volunteer and PATCHes the email link; "Paired" shows VOLUNTEER | MILAL FRIEND
  columns, each pair removable with Undo.
- **Milal friends** (here without a volunteer): self matches, "+ Add friend"; tapping a friend opens a reverse
  picker (volunteers, with that friend's past volunteers as suggestions).
- Picker lists "Expected today" (friends seen in the last 4 weeks) first; others are collapsed unless searching.
- Taps are optimistic (`utils/boardMatches.tsx` mirrors the server's match/unmatch rules; polling results are
  ignored while requests are in flight). New arrivals get a "New" badge for 60s. Paired is newest-first,
  collapsed after 5; tapping a row (not its chips) adds another friend.
- "Set up" first offers to link the check-in to an existing volunteer (search only, no automatic name
  suggestions since sign-in names are often arbitrary; searches all
  volunteers incl. inactive) before creating one (first, last, optional graduation year).

**Classic (second tab, `UserMatch`, fallback)**:

`/ops/matching` (`UserMatch`) loads lightweight lists with `include_day_matched=true` (optionally
`checked_in_today=true`), posts `records/match` / `records/unmatch` for today, and shows `recommended_match`
history from `records/with_recommendations`.

## Weekly announcement (Email page)

`/ops/email` edits the Thursday email to the Google Group. `AnnouncementSettings` (one row) holds the fixed text,
defaults and send day/time; `WeeklyAnnouncement` holds one Saturday's overrides + sent log. Preview, test and
real sends share `announcements/emails.py` (HTML + text, logo inline as `cid:milal-logo`, sent via the same Gmail
SMTP account as hour reports).

Auto-send (off by default): EventBridge Scheduler (`milal-weekly-announcement`, America/New_York) → default
event bus → rule → API destination → `POST /api/announcements/trigger` straight to the App Runner URL with the
token header. The server sends only if auto-send is on, it's past the app's send time, and that Saturday isn't
sent yet (row lock → at most once even when retries overlap). Errors answer 503 so the rule target retries for
up to 24h; the first failure emails `test_recipient`. Changing the send time in the app calls `UpdateSchedule`.

## Hour reports

`/ops/volunteer-hours` → Report tab → `send_volunteer_report` → DOCX template fill → LibreOffice PDF → SMTP
to each linked email; bonus-aware templates in `server/records/templates/`. Batch camp reports use the
`send_milal_camp_report` management command instead.

## Environments & config

| Where | Config |
|---|---|
| Local server | `server/.env` (used by `start_*.sh` and Docker `--env-file`), `server/.envShell` (exports for shell use). `PROD_ENV=false` → SQLite `server/db.sqlite3`. |
| Prod server | Defined in `infra/cdk/lib/config.ts`: plain env vars in code; `DB_PASSWORD`, `EMAIL_HOST_PASSWORD`, `DJANGO_SECRET_KEY`, `ANNOUNCEMENT_TRIGGER_TOKEN` from Secrets Manager (`milal-app/*`); `DB_ENDPOINT`, `DB_USER`, `DB_NAME` from SSM (`/milal-app/*`). |
| Client | `client/src/.env.development.local`, `.env.production.local` (`REACT_APP_AUTH0_DOMAIN/CLIENT_ID/AUDIENCE/CALLBACK_URL`). |
| Redis | Hard-coded `localhost:6379` (cache db 1, celery db 0). |

## Deploy (only on explicit request)

See the Deploys table in `docs/infrastructure.md`. In short: server first (`server/deploy_scripts/deploy-to-ecr.js`,
Docker Desktop running; App Runner auto-deploys from ECR and runs `migrate` on start), then client
(`client/deploy_scripts/deploy-to-s3.js`). Both scripts read targets from the CDK stack outputs.
Infrastructure changes: `npx cdk diff` → user approval → `npx cdk deploy` from `infra/cdk`.

_Last synced: edfd679 (2026-11-26)_
