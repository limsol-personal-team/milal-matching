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
| `src/utils/formSchemas.tsx`, `fieldRenderer.tsx` | Schema-driven create/update forms. |
| `src/utils/dateTime.tsx` | Date helpers (`convertToDateTimeISO`, ...). |
| `src/components/EmailVolunteerDialog.tsx` | Shared "link email to existing volunteer (search only, incl. inactive) or create one" dialog (`mode`: both/link/create). Used by Matching Today board set up and Unlinked emails. No automatic name suggestions — sign-in names are often arbitrary. |
| `src/utils/boardMatches.tsx` | Pure optimistic-update rules for Matching Today board; must mirror `records/views.py` match/unmatch semantics (self row deleted on pairing, self ignored if paired, unmatch without volunteer clears all). |
| `MatchBoard` bottom sheet | Grows to a fixed 85vh once the search box is focused, so filtering can't shrink it and drop the search box behind the phone keyboard. |
| `src/utils/attendanceExport.tsx` | Builds attendance .xlsx client-side with `exceljs` (dynamic import → separate chunk). One column per date, header = real Excel date, names sorted under it. |

## Routes → pages → components

| Route | Page | Components |
|-------|------|------------|
| `/checkin` (public) | `public/CheckinPage` | `SigninForm` — only shows if navigated from `checkin-auth` (`location.state.from === AUTH_REDIRECT`) |
| `/checkin-auth/:token` (public) | `public/CheckinAuthPage` | validates QR token, redirects to `/checkin` |
| `/ops/home` | `HomePage` | — |
| `/ops/volunteers` | `UserPage` | `UserCreate`, `UserUpdate` (incl. `VolunteerHoursUpdate`, `EmailAccountUpdate` — edit + Delink with hours warning), `UserLink` ("Emails" tab: "Add to email group" list in batches of 10 (Google Groups limit), each with Copy / Mark added, plus "Copy message" (invite text with the group unsubscribe address, `GROUP_INVITE_MESSAGE`) above the "Unlinked emails" inbox: compact two-line rows with check-in stats; tap a row for Link to… / Create volunteer / Delete) |
| `/ops/milal-friends` | `MilalFriendPage` | `UserCreate`, `UserUpdate` (view/edit/delete; volunteer-only sections hidden), `AttendanceCalendar` (daily/range views + "Export to Excel") |
| `/ops/matching` | `MatchingPage` | `MatchBoard` ("Today", default tab — mobile volunteer-first board: polls `today_board` every 20s, bottom-sheet friend picker, per-pair remove + Undo, set up unlinked check-ins), `UserMatch` ("Classic", original two-list UI, kept as fallback). Last tab remembered in localStorage by name (`matchingPageTabName`). |
| `/ops/volunteer-hours` | `HoursPage` | `HoursCreate` (bulk create), `Report` (email PDF reports) |
| `/ops/email` | `EmailPage` | Weekly announcement: auto-send switch, upcoming 6 Saturdays + recent sends; `AnnouncementWeekDialog` (per-week overrides prefilled with defaults — only differences are saved; live server-rendered preview in a sandboxed iframe; Copy for Gmail swaps the logo to `/milal-email-logo.png`; Send test to me; Skip this week / Undo skip; Send now), `AnnouncementSettingsDialog` (template text, send day/time). Types in `types/announcements.tsx`. |
| `/ops/checkin-qr` | `CheckinQRPage` | `SigninQRCode`, `SigninToken`, `CheckinHistory` |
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
  not the full `getUserData`. Pickers use `SearchScrollList` / `ScrollList`.
- **Search inputs**: spread `NO_AUTOCORRECT_INPUT_PROPS` (from `SearchScrollList`) into `inputProps` on any name/search field — mobile keyboards otherwise autocorrect names.
- **Mobile**: Matching is used on phones at the venue; keep tap targets ≥ 48px and avoid side-by-side columns there.
- **UI library**: MUI for everything new. antd is only used in `ScrollList` (+ `static/Antdstyle.css`).
- Query strings are built by hand (`?volunteer=${id}`); server filters are DRF `filterset_fields` (see `docs/agent/api.md`).

## Gotchas

- `UserUpdate` serves both user types: pick the schema via `isVolunteer ? UserFormSchema : MilalFriendFormSchema`
  and gate volunteer-only data (hours, linked emails). It loads the selection with `?id=` — the server viewset
  must declare an `id` filter or DRF silently returns everyone.
- Attendance = a `MilalMatching` row for that friend/date (paired or self-match), not check-ins.
- Use `exceljs` for spreadsheets, not the `xlsx` npm package (unmaintained on npm, known CVEs).
- `OpsDashboard`'s theme sets **every** `MuiDrawer` paper to navy (`#081627`) for the sidebar. Any other Drawer
  (e.g. bottom sheets) must set `PaperProps.sx.bgcolor: 'background.paper'` or its text is unreadable.
- `components/UserDetail.tsx` is currently unused (superseded by `UserUpdate`).
- Several components redeclare local `VolunteerData`/`VolunteerHoursData` interfaces instead of importing
  `types/modelSchema.tsx`; when a serializer field changes, grep for both.
- Many `useEffect`s have empty dep arrays and `// @ts-ignore`; match surrounding style, don't mass-refactor.
- `REACT_APP_SERVER_URL` exists in env files but is unused — axios calls are relative `/api/...`.
- Google OAuth client ID is hard-coded in `App.tsx` (legacy; Auth0 is the real auth).

_Last synced: 0d1ae8e (2026-11-26)_
