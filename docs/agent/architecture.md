# Architecture, Flows & Deploy

## Topology

```
Browser ──► CloudFront (E3N5MYFVJ0YF81) ──► S3 bucket `milal-react-app`   (static React build)
   │
   └─ /api/* ──► App Runner service MilalAppServer (us-east-1, 2yypjvydpv.us-east-1.awsapprunner.com)
                  image ECR milal-app:latest, port 8000, health check GET /ping
                  container: gunicorn + in-container redis-server
                  ──► RDS Postgres (DB_* env vars)
                  ──► Gmail SMTP (EMAIL_* env vars)
Auth0 (tenant = AUTH0_DOMAIN, audience https://milal-app.com) issues RS256 JWTs to the SPA.
```

CloudFront distribution `E3N5MYFVJ0YF81` (milal-app.com) has two origins: the S3 bucket and the App Runner URL
(`/api/*`). `/ping` on milal-app.com returns the SPA; hit the App Runner URL directly for health checks.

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

## Hour reports

`/ops/volunteer-hours` → Report tab → `send_volunteer_report` → DOCX template fill → LibreOffice PDF → SMTP
to each linked email; bonus-aware templates in `server/records/templates/`. Batch camp reports use the
`send_milal_camp_report` management command instead.

## Environments & config

| Where | Config |
|---|---|
| Local server | `server/.env` (used by `start_*.sh` and Docker `--env-file`), `server/.envShell` (exports for shell use). `PROD_ENV=false` → SQLite `server/db.sqlite3`. |
| Prod server | App Runner service env vars: `DJANGO_SECRET_KEY`, `PORT`, `PROD_ENV=true`, `DB_*`, `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `EMAIL_*`, `DEFAULT_FROM_EMAIL`. |
| Client | `client/src/.env.development.local`, `.env.production.local` (`REACT_APP_AUTH0_DOMAIN/CLIENT_ID/AUDIENCE/CALLBACK_URL`). |
| Redis | Hard-coded `localhost:6379` (cache db 1, celery db 0). |

## Deploy (only on explicit request)

- **Client second**: `cd client && node deploy_scripts/deploy-to-s3.js` → `npm install && npm run build`, `aws s3 sync`
  (immutable cache for assets, no-cache for `index.html`/manifests), CloudFront invalidation.
- **Server first** (new client code may call new endpoints): Docker Desktop must be running, then
  `cd server && node deploy_scripts/deploy-to-ecr.js` (buildx linux/amd64 push to ECR
  `491362634851.dkr.ecr.us-east-1.amazonaws.com/milal-app:latest`). App Runner has auto-deploy on, so the push
  starts the rollout; watch with `aws apprunner list-operations --service-arn <MilalAppServer arn>`.
  Container start runs `migrate` automatically. (ECS / `MilalAppCluster` in old notes no longer exists.)
- No `server/.dockerignore`: the build context copies local `.env`, `.envShell`, and `db.sqlite3` into the image.

_Last synced: eaeed1a (2026-11-21)_
