# Architecture, Flows & Deploy

## Topology

```
Browser ──► CloudFront (E3N5MYFVJ0YF81) ──► S3 bucket `milal-react-app`   (static React build)
   │
   └─ /api/* ──► ECS service MilalAppService (cluster MilalAppCluster, us-east-1)
                  container: gunicorn + in-container redis-server
                  ──► RDS Postgres (DB_* env vars)
                  ──► Gmail SMTP (EMAIL_* env vars)
Auth0 (tenant = AUTH0_DOMAIN, audience https://milal-app.com) issues RS256 JWTs to the SPA.
```

How `/api/*` on the public domain reaches ECS (CloudFront behavior vs. separate ALB host) is not captured in
the repo — confirm with the user before changing anything there.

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
4. Admin later links unmatched emails to volunteers on `/ops/volunteers` (`UserLink`), which back-fills hours.

## Matching flow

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
| Prod server | ECS task definition env vars: `DJANGO_SECRET_KEY`, `PORT`, `PROD_ENV=true`, `DB_*`, `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `EMAIL_*`, `DEFAULT_FROM_EMAIL`. |
| Client | `client/src/.env.development.local`, `.env.production.local` (`REACT_APP_AUTH0_DOMAIN/CLIENT_ID/AUDIENCE/CALLBACK_URL`). |
| Redis | Hard-coded `localhost:6379` (cache db 1, celery db 0). |

## Deploy (only on explicit request)

- **Client**: `cd client && node deploy_scripts/deploy-to-s3.js` → `npm install && npm run build`, `aws s3 sync`
  (immutable cache for assets, no-cache for `index.html`/manifests), CloudFront invalidation.
- **Server**: `cd server && node deploy_scripts/deploy-to-ecr.js` (buildx linux/amd64 push to ECR
  `491362634851.dkr.ecr.us-east-1.amazonaws.com/milal-app`), then
  `aws ecs update-service --cluster MilalAppCluster --service MilalAppService --force-new-deployment`.
  Container start runs `migrate` automatically.

_Last synced: 2181ce1 (2026-11-21)_
