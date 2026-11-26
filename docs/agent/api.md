# API Contract (server endpoint ↔ client helper)

Base: `/api/` (no trailing slashes). Auth column: **Admin** = `HasAdminPermission`, **Auth** = any valid
Auth0 JWT, **Public** = none (anon throttled 10/min/IP). Client helpers live in
`client/src/utils/serverFunctions.tsx`.

## Volunteers / Milal friends — `users/views.py`

| Method & path | Auth | Client helper | Notes |
|---|---|---|---|
| `GET/POST /volunteers` | Admin | `getUserData` / `postUserData(…, UserTypes.Volunteers)` | Full serializer: `hours`, `bonus_hours`, `linked_emails`, `is_day_matched`, `recommended_match` (6-month window, cached 1h). Filters: `id`, `first_name__icontains`, `last_name__icontains`, `active`. |
| `GET/PUT/DELETE /volunteers/{id}` | Admin | `putUserData` / `deleteUserData` | |
| `GET /volunteers/list_lightweight` | Admin | `getVolunteerListLightweight` | `id, first_name, last_name`; `?include_day_matched=true`, `?checked_in_today=true` (has `saturday_agape` hours today). |
| `POST /volunteers/update_active_state` | Admin | `updateVolunteerActiveState` | Body `{cutoff_date?: "YYYY-MM-DD"}` (default 1 yr ago). Active = created after cutoff OR has hours after cutoff. |
| `GET/POST /milal_friends`, `/milal_friends/{id}` | Admin | same helpers with `UserTypes.MilalFriends` | `recommended_match` uses 60-day window. Filters: `id`, `first_name`, `last_name` (icontains), `active`. |
| `GET /milal_friends/list_lightweight` | Admin | `getMilalFriendListLightweight` | `?include_day_matched=true` |
| `GET/POST /email_accounts`, `PATCH /email_accounts/{id}` | Admin | `getEmailAccounts` / `postEmailAccount` / `patchEmailAccounts` | Filters: `user`, `user__isnull`, `email` (+`email__iexact`: check-in emails keep the case people typed), `display_name__icontains`. List/retrieve include annotated `checkin_count`, `total_hours`, `last_checkin`. PATCH `user` back-fills hours — including `user: null` (delink), which strips that email's hours from the volunteer. |
| `POST /email_accounts/mark_group_added` | Admin | `markEmailsGroupAdded` | `{ids: [...]}` → sets `group_added_at=now` on those linked, not-yet-added emails. Returns `{updated}`. Filter `group_added_at__isnull` + `user__isnull=false` gives the to-add list; responses include `volunteer_name`. |
| `DELETE /email_accounts/{id}` | Admin | `deleteEmailAccount` | Unlinked only (400 if linked). Atomically deletes the email's hours with no volunteer; hours credited to a volunteer are kept (email set null). Returns `{deleted_hours}`. |

## Matching & hours — `records/views.py`

| Method & path | Auth | Client helper | Notes |
|---|---|---|---|
| `GET /records` | Auth | `getMatchData` | Nested full volunteer + friend in response. Filters: `volunteer`, `milal_friend`, `created_at__*`, `match_date__*` (gte/lte/gt/lt/exact). |
| `POST /records/match` | Auth | `postMatchData` | `{milal_friend, volunteer\|null}`. 201 created / 202 already exists. Today only. |
| `POST /records/unmatch` | Auth | `postUnmatchData` | Deletes today's matches matching given ids. Send both ids to remove one pair; friend only = all of that friend's matches today. |
| `GET /records/today_board?active_only=true` | Auth | `getTodayBoard` | One-shot payload for Matching Today board: `{date, volunteers (checked in today + linked), unlinked_checkins [{email_id, email, display_name}], friends, matches [{id, volunteer, milal_friend, created_at}], recent_friend_ids (attended in last 28 days), suggestions {volunteer_id: [{milal_friend, count}]}}` (180-day history, excludes today, most times first, ties by name). 5 queries. |
| `GET /records/attendance?start=&end=` | Auth | `getAttendance` | Friends present per day (YYYY-MM-DD, inclusive): `[{match_date, milal_friend: {id, first_name, last_name}, volunteer: {…} \| null}]`. One `values()` query; use it instead of `GET /records` for ranges (that serializes the full volunteer, hours totals included, per row). 400 on missing/reversed dates. |
| `GET /records/with_recommendations` | Auth | `getMatchDataWithRecommendations` | Exactly one of `?volunteer=` / `?milal_friend=`. Returns `{matches, recommended_match}`. |
| `GET/POST /volunteer_hours`, `PUT/DELETE /volunteer_hours/{id}` | Auth | `getVolunteerHours`, `getVolunteerHoursQuery`, `putVolunteerHours`, `deleteVolunteerHours` | Filters: `volunteer` (+`isnull`), `email`, `service_type` (+`__in=a,b`), `service_date` (exact/gte/lte; **needs a datetime** like `2026-06-01T00:00:00`, a bare date is a 400). |
| `POST /volunteer_hours/bulk_create` | Auth | `postVolunteerHoursBulkCreate` | `{volunteer_ids: [...], service_type, service_date, hours, description}` → one row per id (response includes the new ids, used for Undo). The Hours page sends `service_date` as noon local time. |
| `POST /volunteer_hours/bulk_delete` | Auth | `deleteVolunteerHoursBulk` | `{ids}` → `{deleted}`. Hours page Undo and "Delete all" for an event. 400 if ids aren't UUIDs. |
| `GET /volunteer_hours/checkin_history?date=YYYY-MM-DD` | Auth | `getCheckinHistory` | `saturday_agape` rows for date: `{id, service_date, display_name, email}`. |
| `POST /volunteer_hours/send_volunteer_report` | Auth | `sendVolunteerReport` | `{volunteer_ids, attach_hours_logs?, start_date?, end_date?}`. **Sends email.** Synchronous. |

## Auth / misc — `milalauth/views.py`

| Method & path | Auth | Client helper | Notes |
|---|---|---|---|
| `GET/POST /auth/sign_in_token` | Auth | `getSignInToken` / `postSignInToken` | Single global token in Redis, 24h TTL. POST rotates it (invalidates printed QR codes). |
| `GET /auth/sign_in_check?token=` | Public | `checkSignInToken` | 200 valid / 401. |
| `POST /auth/sign_in_record` | Public | `postSignInRecord` | `{name, email}` → 201 created / 200 already checked in today. |
| `POST /cache/clear_serializer` | Auth | `postClearSerializerCache` | Deletes `SERIALIZER_CACHE*` Redis keys. |
| `GET /ping` (not under `/api`) | Public, unthrottled | — | Health check. |

## Weekly announcement — `announcements/views.py`

| Method & path | Auth | Client helper | Notes |
|---|---|---|---|
| `GET /announcements/overview` | Admin | `getAnnouncementOverview` | `{settings, schedule: {configured, expression, in_sync, error}, weeks: [next 6 Saturdays], recent: [last 4 attempted]}`. Each week: overrides + `send_at`, `status` (standard/custom/no_milal/skipped/sent/failed), skip + sent log. |
| `PUT /announcements/settings` | Admin | `putAnnouncementSettings` | Partial. A send day/time change also moves the AWS schedule; returns `schedule_error` if that failed (settings still saved). |
| `POST /announcements/sync_schedule` | Admin | `syncAnnouncementSchedule` | Points the AWS schedule at the saved send time ("Fix" on the page). |
| `PUT /announcements/weeks/{YYYY-MM-DD}` | Admin | `putAnnouncementWeek` | Saturday only. Full replace of overrides (left out = default). 409 once sent. |
| `POST /announcements/skip` | Admin | `postAnnouncementSkip` | `{saturday, skip, sent_by?}`: skip sets `skipped_at/by` so the trigger leaves that week alone (for weeks sent by hand); `skip: false` undoes. 409 once sent. Send now ignores it. |
| `POST /announcements/preview` | Admin | `postAnnouncementPreview` | `{saturday, overrides}` (unsaved) → `{subject, html (logo as data URI), text, recipient}`. |
| `POST /announcements/send_test` | Admin | `postAnnouncementTest` | `{saturday, overrides, to?}` → `[Test]` email to `to` (else `test_recipient`). **Sends email.** |
| `POST /announcements/send_now` | Admin | `postAnnouncementSendNow` | `{saturday, sent_by?, resend?}` → sends the saved week **to the whole group**. 409 if already sent and no `resend`. |
| `POST /announcements/trigger` | Token header `X-Milal-Trigger-Token` | — (EventBridge) | No JWT, unthrottled. 403 bad token; 200 `{outcome}` for sent/already_sent/auto_send_off/skipped/too_late; **503** for failed/too_early so EventBridge retries (≤24h). |

## Cross-stack sync points

Change these together or things silently break:

| Concept | Server | Client |
|---|---|---|
| Service types | `VolunteerHours.SERVICE_TYPES` (+ migration) | `SERVICE_TYPES` in `utils/constants.tsx` |
| Admin permission | `AUTH0_ADMIN_PERM` in `authz/permissions.py` | `AUTH0_ADMIN_PERM` in `utils/constants.tsx` (+ Auth0 dashboard) |
| Announcement fields | `announcements/models.py`, `serializers.py` | `types/announcements.tsx` |
| Model fields | `users/models.py`, `records/models.py`, serializers | `types/modelSchema.tsx`, local interfaces in components, `utils/formSchemas.tsx` |
| Resource paths | router in `server/urls.py` | `UserTypes` enum + URLs in `serverFunctions.tsx` |

_Last synced: 3cc78cc (2026-11-26)_
