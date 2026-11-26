# Client — React SPA

CRA (`react-scripts` 5) + TypeScript, Node 19.6. `npm start` (:3000), `npm run build`. Env in
`client/src/.env.development.local` / `.env.production.local` (`REACT_APP_AUTH0_*`). Dev requests to `/api/*`
are proxied to Django on :8000.

## Structure

| Path | What |
|------|------|
| `src/App.tsx` | Provider stack: `GoogleOAuthProvider` → `BrowserRouter` → `Auth0ProviderWithNavigate` → `ActiveFilterProvider` → `Router`. |
| `src/providers/routes.tsx` | All routes (`useRoutes`). |
| `src/layout/Dashboard.tsx` | Public shell (check-in, 404, 401). |
| `src/layout/OpsDashboard.tsx` | Admin shell: MUI theme, `Navigator` drawer + `Header` + `<Outlet/>`. |
| `src/components/Navigator.tsx` | Sidebar nav — add an entry here when adding an `/ops/*` page. |
| `src/pages/` | Route-level pages; most are MUI `Tabs` wrapping components. |
| `src/components/` | Feature components (they fetch their own data). |
| `src/utils/serverFunctions.tsx` | **Every API call.** Returns `{ data, error }`, never throws. |
| `src/utils/constants.tsx` | `UserTypes`, `SERVICE_TYPES`, `AUTH0_ADMIN_PERM`, `ACTIVE_FILTER_QUERY`. |
| `src/types/modelSchema.tsx` | TS interfaces mirroring server serializers. |
| `src/utils/formSchemas.tsx`, `fieldRenderer.tsx` | Field schemas for the hours-edit and attendance forms (people forms are hand-written in `PersonProfileDialog`/`PersonCreateDialog`). |
| `src/utils/dateTime.tsx` | Date helpers (`convertToDateTimeISO`, ...). |
| `src/components/EmailVolunteerDialog.tsx` | Shared "link email to existing volunteer (search only, incl. inactive) or create one" dialog (`mode`: both/link/create). Used by Matching Today board set up and Unlinked emails. No automatic name suggestions — sign-in names are often arbitrary. |
| `src/utils/boardMatches.tsx` | Pure optimistic-update rules for Matching Today board; must mirror `records/views.py` match/unmatch semantics (self row deleted on pairing, self ignored if paired, unmatch without volunteer clears all). |
| `MatchBoard` bottom sheet | Grows to a fixed 85vh once the search box is focused, so filtering can't shrink it and drop the search box behind the phone keyboard. |
| `src/components/DateRangeField.tsx` | Shared date-range input: one `react-day-picker` calendar (tap first day, then last; `resetOnSelect`), preset chips that apply at once, optional "All time" (empty range). Values are local `YYYY-MM-DD` strings. Saturdays bold. |
| `src/components/VolunteerChecklist.tsx` | Searchable checkbox multi-select (48px rows, "Select all/shown", Clear, per-person warning notes). Prefer it over `SearchScrollList` for picking many people. |
| `src/utils/attendanceExport.tsx` | Builds attendance .xlsx client-side from `AttendanceRow`s with `exceljs` (dynamic import → separate chunk). One column per date, header = real Excel date, names sorted under it. |

## Routes → pages → components

| Route | Page | Components |
|-------|------|------------|
| `/checkin` (public) | `public/CheckinPage` | `SigninForm` — only shows if navigated from `checkin-auth` (`location.state.from === AUTH_REDIRECT`) |
| `/checkin-auth/:token` (public) | `public/CheckinAuthPage` | validates QR token, redirects to `/checkin` |
| `/ops/home` | `HomePage` | — |
| `/ops/volunteers` | `UserPage` | "Volunteers": `PeopleDirectory` (search + Add → `PersonCreateDialog`: names, optional check-in email (looked up case-insensitively: links an existing unlinked email with its past hours, else creates it linked), DOB, grad year, notes; duplicate-name warning) → tap a name → `PersonProfileDialog` (stats: total hours incl. bonus, Saturdays, last served; often-with; editable details, Save shows only when changed, empty fields sent as null so they really clear; hours list → `VolunteerHoursUpdate`; emails → `EmailAccountUpdate` (edit + Delink); Delete suggests turning off Active instead), `UserLink` ("Emails" tab: "Add to email group" list in batches of 10 (Google Groups limit), each with Copy / Mark added, plus "Copy message" (invite text with the group unsubscribe address, `GROUP_INVITE_MESSAGE`) above the "Unlinked emails" inbox: compact two-line rows with check-in stats; tap a row for Link to… / Create volunteer / Delete) |
| `/ops/milal-friends` | `MilalFriendPage` | "Friends": `PeopleDirectory` (same as volunteers; volunteer-only fields and sections hidden), `AttendanceCalendar` (one `DateRangeField`, default "Last Saturday"; a single day shows who each friend was with, a range shows days attended; list scrolls in place; collapsed "Not seen" = active friends with no attendance; Excel export; data from `getAttendance`) |
| `/ops/matching` | `MatchingPage` | `MatchBoard` ("Today", default tab — mobile volunteer-first board: polls `today_board` every 20s, bottom-sheet friend picker, per-pair remove + Undo, set up unlinked check-ins), `UserMatch` ("Classic", original two-list UI, kept as fallback). Last tab remembered in localStorage by name (`matchingPageTabName`). |
| `/ops/volunteer-hours` | `HoursPage` | `HoursCreate` ("Add hours": event type chips (Special event = `other`), name, date, hours presets → `VolunteerChecklist` → review dialog → Undo snackbar; "Recent events" groups the last 12 months of `other`/`orientation`/`backfill` rows by type + day + name, tap to remove people, delete all, or "Add people" (prefills the form; people already in it are flagged)), `Report` ("Send reports": `DateRangeField` ("All time" default) → `VolunteerChecklist` (flags volunteers with no linked email; they're skipped, not sent) → summary + review dialog → readable sent/failed result) |
| `/ops/email` | `EmailPage` | Weekly announcement: auto-send switch, upcoming 6 Saturdays + recent sends; `AnnouncementWeekDialog` (per-week overrides prefilled with defaults — only differences are saved; live server-rendered preview in a sandboxed iframe; Copy for Gmail swaps the logo to `/milal-email-logo.png`; Send test to me; Skip this week / Undo skip; Send now), `AnnouncementSettingsDialog` (template text, send day/time). Types in `types/announcements.tsx`. |
| `/ops/checkin-qr` | `CheckinQRPage` | `SigninQRCode` (QR canvas with white margin; Copy image (PNG to clipboard) / Download PNG), `SigninToken`, `CheckinHistory` |
| `/ops/developer` | `DeveloperPage` | `ClearCache`, `ActiveFilterToggle`, `UpdateVolunteerActiveState` |
| `/ops/contact` | `ContactPage` | — |

All `/ops/*` routes are wrapped in `Auth0Guard`, which requires login **and** the `admin` permission in the
decoded access token (else → `/401`).

## Patterns to follow

- **Auth token**: `const { getAccessTokenSilently } = useAuth0();` then
  `const token = await getAccessTokenSilently(); const res = await someServerFn(token, ...)`; check `res.error`.
- **Feedback**: `AlertToaster` with `errorStatus/successStatus/successMessage` state props.
- **Active filter**: `useActiveFilter().showActiveOnly` → append `ACTIVE_FILTER_QUERY` (`active=true`) to list queries.
- **Lists/dropdowns**: use `getVolunteerListLightweight` / `getMilalFriendListLightweight` (id + name only),
  not the full `getUserData`. Pickers use `VolunteerChecklist` (multi) or `SearchScrollList`.
- **Search inputs**: spread `NO_AUTOCORRECT_INPUT_PROPS` (from `SearchScrollList`) into `inputProps` on any name/search field — mobile keyboards otherwise autocorrect names.
- **Mobile**: Matching is used on phones at the venue; keep tap targets ≥ 48px and avoid side-by-side columns there.
- **UI library**: MUI only (antd was removed).
- **Code splitting**: `providers/routes.tsx` lazy-loads every `/ops/*` page and `OpsDashboard` (`React.lazy` + `page()` Suspense wrapper). Public check-in pages stay in the main bundle; keep heavy imports out of them.
- Query strings are built by hand (`?volunteer=${id}`); server filters are DRF `filterset_fields` (see `docs/agent/api.md`).

## Gotchas

- `PeopleDirectory`/`PersonProfileDialog`/`PersonCreateDialog` serve both user types: gate volunteer-only fields
  and data (grad year, bonus %, hours, linked emails) on `isVolunteer`. The profile loads with `?id=` — the server
  viewset must declare an `id` filter or DRF silently returns everyone.
- Attendance = a `MilalMatching` row for that friend/date (paired or self-match), not check-ins.
- Date ranges: use `DateRangeField` (react-day-picker), not two date inputs. MUI X's `DateRangePicker` is Pro-only (paid).
- Use `exceljs` for spreadsheets, not the `xlsx` npm package (unmaintained on npm, known CVEs).
- `OpsDashboard`'s theme sets **every** `MuiDrawer` paper to navy (`#081627`) for the sidebar. Any other Drawer
  (e.g. bottom sheets) must set `PaperProps.sx.bgcolor: 'background.paper'` or its text is unreadable.
- `components/UserDetail.tsx` is currently unused (superseded by `PersonProfileDialog`).
- Several components redeclare local `VolunteerData`/`VolunteerHoursData` interfaces instead of importing
  `types/modelSchema.tsx`; when a serializer field changes, grep for both.
- Many `useEffect`s have empty dep arrays and `// @ts-ignore`; match surrounding style, don't mass-refactor.
- `REACT_APP_SERVER_URL` exists in env files but is unused — axios calls are relative `/api/...`.
- Google OAuth client ID is hard-coded in `App.tsx` (legacy; Auth0 is the real auth).

_Last synced: edfd679 (2026-11-26)_
