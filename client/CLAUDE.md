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

## Routes → pages → components

| Route | Page | Components |
|-------|------|------------|
| `/checkin` (public) | `public/CheckinPage` | `SigninForm` — only shows if navigated from `checkin-auth` (`location.state.from === AUTH_REDIRECT`) |
| `/checkin-auth/:token` (public) | `public/CheckinAuthPage` | validates QR token, redirects to `/checkin` |
| `/ops/home` | `HomePage` | — |
| `/ops/volunteers` | `UserPage` | `UserCreate`, `UserUpdate` (incl. `VolunteerHoursUpdate`, `EmailAccountUpdate`), `UserLink` (link emails → volunteers) |
| `/ops/milal-friends` | `MilalFriendPage` | `UserDetail`, `UserCreate`, `AttendanceCalendar` |
| `/ops/matching` | `MatchingPage` | `UserMatch` |
| `/ops/volunteer-hours` | `HoursPage` | `HoursCreate` (bulk create), `Report` (email PDF reports) |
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
- **UI library**: MUI for everything new. antd is only used in `ScrollList` (+ `static/Antdstyle.css`).
- Query strings are built by hand (`?volunteer=${id}`); server filters are DRF `filterset_fields` (see `docs/agent/api.md`).

## Gotchas

- Several components redeclare local `VolunteerData`/`VolunteerHoursData` interfaces instead of importing
  `types/modelSchema.tsx`; when a serializer field changes, grep for both.
- Many `useEffect`s have empty dep arrays and `// @ts-ignore`; match surrounding style, don't mass-refactor.
- `REACT_APP_SERVER_URL` exists in env files but is unused — axios calls are relative `/api/...`.
- Google OAuth client ID is hard-coded in `App.tsx` (legacy; Auth0 is the real auth).

_Last synced: 2181ce1 (2026-11-21)_
