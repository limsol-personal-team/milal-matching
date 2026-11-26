# Server — Django/DRF API

Run commands from `server/` with the root venv active (`source ../venv/bin/activate`) and env loaded
(`source .envShell`, or `./start_server.sh` from the repo root). Python 3.10, Django 3.2, DRF 3.12.

## Layout

| Path | What |
|------|------|
| `server/settings.py` | Base settings. Imports `config/prod_settings.py` if `PROD_ENV=true`, else `config/dev_settings.py` (DB, email, GSheet IDs). |
| `server/urls.py` | Single DRF `DefaultRouter(trailing_slash=False)` mounted at `/api/`; plus `/admin/`, `/ping`. |
| `common/models.py` | `BaseModel` (abstract): UUID `id`, `created_at`, `last_updated`. All models inherit it. |
| `users/` | `Volunteer`, `MilalFriend`, `EmailAccount` models, viewsets, serializers; `utils.py` = bonus-hours math. |
| `records/` | `MilalMatching`, `VolunteerHours` models/viewsets; `utils.py` = DOCX/PDF report generation; `templates/` = email bodies + `volunteer_report_template.docx`. |
| `announcements/` | Weekly announcement email (Email page): `AnnouncementSettings` singleton + `WeeklyAnnouncement`; `emails.py` renders (template `templates/announcements/weekly_email.html`, logo `assets/`), `sending.py` sends/trigger logic, `schedule.py` moves the EventBridge schedule (boto3). |
| `milalauth/` | No models. `AuthViewSet` (QR check-in token + public sign-in), `CacheViewSet`, `PingView`. |
| `authz/` | `HasAdminPermission` (Auth0 `admin` permission claim), `Auth0Token`. |
| `utils/` | `cache_serializer_field` decorator, `NoThrottle`, Google Sheets client (legacy, unused by views). |
| `server/celery.py`, `records/tasks.py` | Celery is configured but **no tasks exist and no worker runs in prod**. Work is synchronous. |

## Data model

```
Volunteer (first_name, last_name, dob, description, active, graduation_year, bonus_percentage)
  ↑ user (FK, SET_NULL, nullable)
EmailAccount (email, display_name, group_added_at)  ← created automatically at QR check-in
  ↑ email (FK)              ↑ volunteer (FK)
VolunteerHours (service_type, service_date [datetime], hours [float], description)
MilalMatching (match_date [date, auto_now_add], volunteer FK nullable, milal_friend FK)
MilalFriend (first_name, last_name, dob, description, active)
AnnouncementSettings (pk=1: auto_send, send_weekday/time, recipient, template text + weekly defaults)
WeeklyAnnouncement (saturday unique, overrides [null = default], skipped_at/by, sent_at/sent_by/last_error)
```

- `VolunteerHours.SERVICE_TYPES`: `saturday_agape` (4.5 hrs default), `orientation`, `backfill`, `other`.
  Constants are tuples `(key, default_hours)` — use `VolunteerHours.SATURDAY_AGAPE[0]` for the key.
- `MilalMatching` with `volunteer=None` = friend is "self" (unpaired) for the day.
- `Volunteer.active` is a soft-delete/activity flag, recomputed in bulk by `POST /api/volunteers/update_active_state`.
- `bonus_percentage` adds `ceil-to-0.5(total * pct/100)` hours — always go through
  `users.utils.calculate_volunteer_hours_with_bonus`, never sum hours manually for anything user-facing.

## Auth & permissions

- JWTs from Auth0 (RS256, JWKS) via `rest_framework_simplejwt` `JWTTokenUserAuthentication`. No Django users.
- `Volunteer`, `MilalFriend`, `EmailAccount` viewsets → `HasAdminPermission`.
- `MilalMatching`, `VolunteerHours`, `auth/sign_in_token`, `cache/*` → `IsAuthenticated` only.
- `announcements/*` → `HasAdminPermission`, except `announcements/trigger`: shared token header, no JWT, no throttle.
- Public (no auth): `auth/sign_in_check`, `auth/sign_in_record`, `/ping`. Anon throttle = **10/min**; the two check-in actions use `CheckinRateThrottle` (scope `checkin`, **120/min**).

## Key behaviors

- **"Today"** is always `timezone.localtime(timezone.now()).date()` (TZ = America/New_York). Match/unmatch only
  act on today's date; `match_date` cannot be backdated through the API.
- **Match** (`records/match`): idempotent (202 if exists). Pairing a real volunteer deletes the friend's
  self-match for today; a self-match is ignored if the friend is already paired.
- **QR check-in** (`auth/sign_in_record`): get-or-create `EmailAccount` by email, dedupe per email per day,
  creates `saturday_agape` hours with `volunteer=account.user` (may be null until linked).
- **Linking emails**: PATCHing `EmailAccount.user` back-fills `volunteer` on all that email's `VolunteerHours`
  (`EmailAccountSerializer.update`). Delinking (`user: null`) therefore removes those hours from the volunteer.
- **Milal email group**: a consumer Google Group (no API), so members are added by hand. `group_added_at` null +
  linked = "to add" list on Volunteers → Emails; `POST email_accounts/mark_group_added {ids}` records it. Migration
  0004 marked every email linked at deploy time as already added.
- **Weekly announcement**: `send_now`, `send_test` and the EventBridge `trigger` **send real email** (the group is
  ~200 people). Auto-send is off by default. Trigger logic in `sending.run_trigger`: off or week skipped → 200; before send time →
  503 (retry); after Saturday noon → 200 skip; send failure → 503 + one alert email. `send_week` locks the row
  so overlapping retries send once. Test locally under
  `override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')`.
- **Deleting emails**: `EmailAccountViewSet.destroy` refuses linked emails and deletes an unlinked email's
  volunteer-less hours with it — otherwise they'd be orphaned (no volunteer, no email) since the FK is SET_NULL.
- **Reports** (`volunteer_hours/send_volunteer_report`): per volunteer → DOCX from template → PDF via LibreOffice
  (`soffice`) → email to all linked addresses; runs synchronously in the request; temp files removed after.
- **Matching board** (`records/today_board`): volunteers are the limiting resource — only today's `saturday_agape`
  check-ins appear; unlinked-email check-ins are returned separately so staff can create + link a volunteer on the spot.
- **Caching**: `recommended_match` on full Volunteer/MilalFriend serializers is cached in Redis for 1h
  (`@cache_serializer_field`). Clear with `POST /api/cache/clear_serializer` (Developer page button).

## Management commands

| Command | Purpose |
|---------|---------|
| `filter_recent_users [--month --year]` | Volunteers with hours since a month. |
| `get_users_by_emails <file>` | Names for a list of emails. |
| `export_volunteer_hours <uuid> [--start_date --end_date --docx --pdf --logs ...]` | Local report files. |
| `seed_dev_data [--flush] [--today] [--crowd N]` | Local-only sample data (12 volunteers, 8 friends, linked + unlinked emails, ~12 Saturdays of hours/matches; friends attend ~80% of weeks). Idempotent via uuid5 IDs; refuses unless SQLite + `PROD_ENV` false. `--today` adds today's check-ins (6 linked + 2 unlinked emails); history never includes today. `--crowd N` adds N name-only volunteers + N/3 friends (1 in 6 inactive; max 528) for long-list UI. |
| `send_milal_camp_report --emails ... --start_date --end_date --hours [--attach_hours_logs] [--dry-run]` | Ensures an `other` hours record described `Milal Camp <year>` exists per email (creates if missing), then **emails** a camp-scoped PDF. |

## Gotchas

- `VolunteerHours` has both `volunteer` and `email` FKs and either may be null. Query by `volunteer` and reach
  emails via `volunteer.emailaccount_set` (see `/prod-shell-setup`).
- `records/templates/volunteer_report_template.docx` is **untracked** (root `.gitignore` has `*.docx`). It exists
  only locally and gets into the Docker image via `COPY .`; a fresh clone can't generate reports.
- Shared Wi-Fi at Saturday check-in means many volunteers share one IP, hence the separate 120/min `checkin` throttle.
  DRF keys throttles on the whole `X-Forwarded-For` chain (`NUM_PROXIES` unset); behind CloudFront + App Runner the
  hop count is unverified, so don't set `NUM_PROXIES` without checking real headers (a wrong value keys on a proxy IP).
- `VolunteerSerializer` (full) is expensive: per-object hours aggregates + recommendations. Use the
  `list_lightweight` actions for dropdowns/lists.
- Several views import inside functions to avoid circular imports (`users` ↔ `records` serializers).
- Announcement overrides: `null` = use the default, `""` = deliberately blank (e.g. no notice this week).
- The EventBridge schedule is CDK-created but its time is moved by the app; a later `cdk deploy` that changes
  the schedule resource resets it to the CDK default. The Email page shows "doesn't match" → **Fix**.
- `DEBUG` off ⇒ browsable API disabled (JSON renderer only).
- Prod container runs `migrate` then `redis-server` then `gunicorn` (see `Dockerfile`) — migrations auto-apply on deploy.
  `gunicorn.conf.py`: 2 workers × 4 threads, 120s timeout (App Runner's request cap), access log on. Prod DB uses
  `CONN_MAX_AGE=60` (Django 3.2 has no connection health checks: after an RDS restart one request may fail, then it reconnects).
- LibreOffice gets a per-process/thread profile (`-env:UserInstallation`) in `records/utils.py`; parallel conversions
  sharing the default profile fail. The client sends reports in batches of 5 to stay under 120s.

_Last synced: edfd679 (2026-11-26)_
