# MediSlot — Flask to React + Tailwind Migration Roadmap

## Goal

MediSlot ke Python, Flask, MySQL aur REST API backend ko preserve karte hue frontend ko vanilla HTML/JavaScript CSS se **React + Tailwind CSS** mein migrate karna hai.

Migration ke baad desired architecture:

- React SPA for public pages and patient/doctor/admin dashboards
- Flask for REST APIs, authentication, authorization, booking rules, email aur PDF
- MySQL for data
- Tailwind CSS for UI styling
- React Router for client-side navigation
- Flask session cookie for authentication
- CSRF token flow for state-changing API requests

## Stack decision

- **Frontend:** React 18/19, Vite, React Router, Tailwind CSS
- **Backend:** Existing Flask app and existing `/api/v1/*` endpoints
- **Data:** Existing MySQL schema aur SQL helpers
- **State/API:** React Context for auth/session; page-level state; optionally React Query for server state
- **Forms:** Native browser validation plus controlled React form components
- **Icons:** Existing icon/style library se migrate; avoid unneeded new dependencies
- **Testing:** Vitest + React Testing Library for components; existing Flask `unittest` suite for backend
- **HTTP:** Same-origin API calls so Flask session cookies aur CSRF behavior unchanged

## Important constraint

React migration ke baad bhi sirf frontend replace hona chahiye. Database migration, Flask rewrite, Node backend, ya ORM introduction optional later phases ke bina required nahi hain.

## Existing UI inventory

React conversion ke liye existing screens:

- Home / doctor search
- Doctor profile + availability
- Login
- Register
- Forgot password
- Reset password
- Patient appointments
- Doctor dashboard
- Admin dashboard
- Admin appointments
- Admin doctor management
- Doctor availability management

Existing REST areas:

- Public doctor/specialty APIs
- Auth, CSRF, password reset aur session APIs
- Patient appointment APIs
- Doctor appointment APIs
- Admin doctor and availability APIs
- Admin appointment/report APIs
- Receipt download

## Final folder target

```text
MediSlot/
  app/
    api/
    static/
      react/                 # Built React assets served by Flask
  frontend/
    src/
      app/
      components/
        layout/
        ui/
        forms/
      features/
        auth/
        doctors/
        appointments/
        doctor-dashboard/
        admin/
      lib/
        api.js
        auth.js
        routes.js
      pages/
      styles/
      test/
    public/
    package.json
    vite.config.js
  tests/
  ROADMAP.md
  REACT_MIGRATION_ROADMAP.md
```

---

## Phase 0 — Baseline aur migration freeze

**Objective:** Migration start se pehle current behavior aur API contracts lock karna.
**Status:** Complete. Baseline evidence and API/page contract inventory are recorded in [REACT_MIGRATION_BASELINE.md](REACT_MIGRATION_BASELINE.md). Existing staged worktree changes were preserved rather than cleaned or reset.

**Tasks**

1. Clean worktree create aur migration branch banana: `git switch -c migration/react-tailwind`.
2. Existing Flask unit suite run aur baseline save karna.
3. `/api/v1/health` aur main pages manually smoke-test karna.
4. Har API ka request/response, success/error shape aur auth requirement document karna.
5. Existing JS flow ko route/page matrix mein map karna.
6. Accessibility baseline capture karna:
   - keyboard navigation
   - labels
   - notices
   - focus behavior
   - mobile layouts

**Files to inspect**

- `app/__init__.py`
- `app/api/*.py`
- `app/static/js/*.js`
- `app/templates/*.html`
- `tests/*.py`

**Exit criteria**

- Existing tests pass.
- 12 frontend screens aur API dependencies ki inventory ready ho.
- Existing auth/CSRF behavior documented ho.
- Visual/audience baseline screenshots ready hon.

**Completion evidence:** `python -m unittest discover` passes (76 tests, 3 opt-in live MySQL checks skipped). The auth test fixture explicitly disables email by default so local `.env` settings cannot change the test outcome. Desktop homepage/sign-in/doctor-profile and 375px mobile homepage were visually captured; public API, route inventory, and responsive/accessibility observations are recorded in the baseline document.

**Suggested commit:** `chore: establish react migration baseline`

---

## Phase 1 — React and Tailwind foundation

**Objective:** Isolated React build setup dena bina production UI ko todhe.

**Tasks**

1. Project root mein Vite React app banana:

   ```powershell
   npm create vite@latest frontend -- --template react
   cd frontend
   npm install
   npm install react-router-dom
   npm install -D tailwindcss @tailwindcss/vite vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event
   ```

2. Vite ko Flask API ke liye same-origin proxy banana.
3. Tailwind base setup aur global CSS add karna.
4. React testing setup aur lint/build scripts add karna.
5. `App`, `Router`, `Layout`, `NotFound`, loading aur error boundary components banana.
6. Flask homepage ko initially unchanged rakhna.

**Development proxy example**

```js
server: {
  proxy: {
    "/api": "http://127.0.0.1:5000",
  },
},
```

**Exit criteria**

- `npm run dev` React shell run kare.
- React `/api/v1/health` call successfully Flask se receive kare.
- Production `npm run build` pass kare.
- Vitest setup pass kare.

**Suggested commit:** `chore(frontend): add vite react tailwind foundation`

---

## Phase 2 — API client, auth state aur shared UI

**Objective:** Existing Flask session/CSRF contract ko React ke reusable abstractions mein lana.
**Status:** Complete.

**Tasks**

1. Central API client banana:
   - JSON request handling
   - mutation methods ke liye CSRF fetch
   - consistent error normalization
   - `credentials: "same-origin"`
   - 401/403 handling hooks
2. `/api/v1/auth/me` se current-user session initialize karna.
3. Auth context/provider banana.
4. Protected route wrapper banana patient/doctor/admin roles ke liye.
5. Shared Tailwind components:
   - `Button`
   - `Input`
   - `Select`
   - `Card`
   - `Alert`
   - `PageHeader`
   - `Spinner`
   - `EmptyState`
   - `Modal`
   - `Pagination`
6. Shared layout:
   - public header
   - role dashboard navigation
   - mobile menu
   - skip link
   - footer
7. Password visibility/suggestion behavior preserve karna.

**Exit criteria**

- Login session refresh par persist rahe.
- Wrong role protected route par blocked ho.
- Mutations existing CSRF header use karein.
- Shared components unit-tested hon.

**Completion evidence:** Same-origin API client normalizes Flask errors, serializes JSON, and fetches CSRF tokens before mutations. Auth/session state, role guards, public/dashboard layouts, accessible shared controls, modal, pagination, password visibility/suggestion, and a render error boundary are implemented. `npm run test` passes (6 files, 17 tests); `npm run build` passes. Browser smoke check confirmed React loads, `/api/v1/health` returns `ok` through Vite, unauthenticated `/auth/me` is handled as signed out, and `/auth/csrf` returns a token plus the Flask session cookie.

**Suggested commit:** `feat(frontend): add api client auth state and shared ui`

---

## Phase 3 — Public doctor discovery

**Objective:** Home/search aur doctor detail pages ko React mein migrate karna.
**Status:** Complete.

**Tasks**

1. `/` React route aur doctor search page banana.
2. `/doctors/:doctorId` React route banana.
3. Specialty loading aur search filters implement karna.
4. Search query params ko URL mein preserve karna.
5. Pagination aur stale-request protection implement karna.
6. Profile aur date-specific availability render karna.
7. Loading, no-result, API failure aur invalid doctor states banana.
8. Date/time timezone display ko existing clinic timezone behavior ke saath align karna.

**Existing APIs**

- `GET /api/v1/specialties`
- `GET /api/v1/doctors`
- `GET /api/v1/doctors/<doctor_id>`
- `GET /api/v1/doctors/<doctor_id>/availability`

**Exit criteria**

- Existing search/filter/pagination behavior match ho.
- Existing screen ke mobile aur desktop layouts usable hon.
- Search result stale responses overwrite na karein.

**Completion evidence:** React routes for `/` and `/doctors/:doctorId` now render doctor search, profile, and date-specific availability using the existing Flask APIs. URL filters, pagination, stale-request protection, selected-slot restoration, loading/empty/error states, and timezone display are covered. `npm run test` passes (8 files, 25 tests), and `npm run build` passes. Local smoke checks confirmed the Vite-to-Flask health proxy, real doctor search/profile data, and no horizontal overflow at 375px. Booking remains in Phase 5.

**Suggested commit:** `feat(frontend): migrate doctor search and profiles`

---

## Phase 4 — Authentication and password recovery

**Objective:** Auth screens ko React mein convert karna.
**Status:** Complete.

**Tasks**

1. `/login` page aur login form implement karna.
2. `/register` page aur password policy UI implement karna.
3. `next`/return URL ko open redirect se protect karna.
4. `/forgot-password` aur `/reset-password/:token` implement karna.
5. Login ke baad role-specific redirect preserve karna.
6. Logout action aur session expiry behavior implement karna.
7. Password reset ke generic success behavior ko maintain karna.

**Existing APIs**

- `GET /api/v1/auth/csrf`
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/password-reset`
- `GET /api/v1/auth/password-reset/validate?token=...`
- `POST /api/v1/auth/password-reset/confirm`
- `GET /api/v1/auth/me`

**Exit criteria**

- Registration, login, logout aur both password reset flows pass.
- Invalid token aur reset-confirmation states correct hon.
- CSRF aur session cookie regressions na hon.

**Completion evidence:** React login, patient registration, forgot-password, and reset-password routes are connected to the existing session/CSRF client. Same-origin `next` paths are validated; login falls back to the backend's role-specific redirect, registration returns to sign-in, logout navigates to sign-in, and API 401s expire shared auth state so protected routes return to login. A no-store/no-referrer token-validation API preserves the legacy invalid-link-before-form behavior. Frontend tests pass (10 files, 38 tests), `npm run build` passes, and `python -m unittest discover` passes (77 tests, 3 opt-in MySQL tests skipped). Browser smoke checked the auth forms and immediate invalid-token state through the Vite-to-Flask proxy.

**Suggested commit:** `feat(frontend): migrate authentication flows`

---

## Phase 5 — Patient booking lifecycle

**Objective:** Patient appointment selection aur management ko React mein migrate karna.
**Status:** Complete.

**Tasks**

1. Doctor profile se slot selection aur booking confirmation flow banana.
2. `/dashboard/patient` appointments view banana.
3. Upcoming/past appointment filters aur status presentation banana.
4. Cancel flow mein confirmation dialog aur clear error states rakhna.
5. Reschedule flow implement karna.
6. Receipt PDF download preserve karna.
7. Double-submit aur stale availability edge cases handle karna.

**Existing APIs**

- `POST /api/v1/appointments`
- `GET /api/v1/appointments`
- `GET /api/v1/appointments/<appointment_id>`
- `PATCH /api/v1/appointments/<appointment_id>`
- `POST /api/v1/appointments/<appointment_id>/cancel`
- `GET /api/v1/appointments/<appointment_id>/receipt.pdf`

**Exit criteria**

- Create/cancel/reschedule flows pass automated aur browser tests.
- PDF download authenticated aur ownership-scoped rahe.
- Conflict/repeated submit response clear aur user-safe ho.

**Completion evidence:** Doctor profile booking now requires a patient session, preserves selected slots through safe sign-in/registration return URLs, confirms bookings with CSRF, prevents duplicate submissions, and refreshes availability after a slot conflict. The protected `/dashboard/patient` route supports upcoming/past filters, URL-backed pagination, clinic-timezone display, receipt downloads, cancellation confirmation, and rescheduling with stale-response protection. Focused tests cover booking success/conflict/double-submit, role restrictions, cancellation, rescheduling, pagination, empty/error states, and stale availability. `npm run test` passes (11 files, 49 tests), `npm run build` passes, and `python -m unittest discover` passes (77 tests, 3 opt-in MySQL tests skipped). A browser smoke test rendered the protected patient dashboard using mocked API responses; no real bookings or cancellations were made, and no horizontal overflow was detected.

**Suggested commit:** `feat(frontend): migrate patient booking lifecycle`

---

## Phase 6 — Doctor dashboard

**Objective:** Doctor-only workflows ko React mein lana.
**Status:** Complete.

**Tasks**

1. `/dashboard/doctor` page implement karna.
2. Date/status filters aur appointment detail views banana.
3. Completed/no-show status actions implement karna.
4. Patient details ko role-allowed scope mein render karna.
5. Pagination aur loading/empty/error states banana.

**Existing APIs**

- `GET /api/v1/doctor/appointments`
- `PATCH /api/v1/doctor/appointments/<appointment_id>/status`

**Exit criteria**

- Doctor sirf apne appointments dekh aur update kar sake.
- Invalid status transition/backend conflict handled ho.
- Patient/doctor/admin role isolation tested ho.

**Completion evidence:** The protected `/dashboard/doctor` React route now lists only the signed-in doctor's appointments using the existing ownership-scoped API. Date/status filters and pagination are URL-backed; patient contact/reason details and clinic-timezone appointment times are displayed. Doctors can mark booked appointments completed or no-show only after the appointment starts, with confirmation, CSRF protection, duplicate-submit blocking, and conflict refresh/error handling. Focused tests cover role restrictions, filters, pagination, date defaults, stale responses, status changes, conflicts, and loading/empty/error states. `npm run test` passes (12 files, 59 tests), `npm run build` passes, and `python -m unittest discover` passes (77 tests, 3 opt-in MySQL tests skipped). A browser smoke test with mocked API responses rendered the doctor dashboard and verified no horizontal overflow; no appointment mutations were made.

**Suggested commit:** `feat(frontend): migrate doctor dashboard`

---

## Phase 7 — Admin dashboards, doctors aur availability

**Objective:** Sabse complex admin workflows ko React mein migrate karna.
**Status:** Complete.

**Tasks**

1. `/dashboard/admin` reports page banana.
2. `/dashboard/admin/appointments` list/filter/cancel page banana.
3. `/dashboard/admin/doctors` doctor CRUD page banana.
4. `/dashboard/admin/doctors/:id/availability` schedule management banana.
5. Specialty forms aur active/deactivated doctor states banana.
6. Working hours, breaks aur unavailable dates ko clear UI se manage karna.
7. Destructive actions ke liye confirmation dialogs aur audit-safe messages rakhna.

**Existing APIs**

- `GET/PATCH/POST /api/v1/admin/doctors`
- `GET/PUT /api/v1/admin/doctors/<doctor_id>/availability`
- `GET /api/v1/admin/appointments`
- `GET /api/v1/admin/reports/appointments`

**Exit criteria**

- Doctor create/edit/deactivate flows pass.
- Availability validation aur conflict behavior preserved ho.
- Admin appointment search/filter/cancel flows pass.
- Non-admin access blocked rahe.

**Completion evidence:** React now provides admin appointment reports, appointment search/filter/pagination and cancellation, doctor create/edit/activation management, and doctor availability scheduling with validation and conflict feedback. Role-protected routes and focused workflow tests cover the admin screens. `npm run test` passes (13 files, 69 tests), `npm run build` passes, and `python -m unittest discover` passes (77 tests, 3 opt-in MySQL tests skipped). A browser smoke test loaded all four admin routes with mocked API responses at 375px and found no horizontal overflow; no real mutations were performed.

**Suggested commit:** `feat(frontend): migrate admin management dashboards`

---

## Phase 8 — Tailwind cleanup aur design system

**Objective:** Existing CSS behavior ko consistent, maintainable Tailwind system mein convert karna.
**Status:** Complete.

**Tasks**

1. Existing `style.css` classes ko Tailwind components mein split karna.
2. Shared theme tokens define karna:
   - colors
   - typography
   - spacing
   - radius
   - shadows
   - focus rings
3. Responsive breakpoints aur mobile navigation verify karna.
4. Unused legacy CSS aur JS remove karna.
5. Typography, cards, tables, forms aur notices ko consistent banana.
6. Dark mode only tabhi add karna agar feature explicitly requested ho.

**Exit criteria**

- Production bundle mein required styles ho.
- Mobile 320px se desktop tak major flows usable hon.
- Legacy CSS/JS dead code remove ho.
- New design existing project identity ko retain kare.

**Completion evidence:** Added shared Tailwind theme tokens for brand and neutral colors, typography, spacing, content widths, control/card radii, shadows, and focus rings. Updated reusable controls, cards, alerts, headings, dialogs, and public/dashboard layouts to use the shared design system while preserving MediSlot's existing teal-and-slate appearance. Responsive browser checks covered public search, registration, and all four admin pages at 320px, 375px, 768px, and 1440px with no horizontal overflow; the mobile admin navigation opened correctly. At the end of Phase 8, legacy assets were still linked from Flask templates; Phase 11 removed them after the React production integration and route checks.

**Suggested commit:** `refactor(frontend): establish react tailwind design system`

---

## Phase 9 — Integration testing and quality gates

**Objective:** React aur Flask migration ko release-ready banana.
**Status:** Complete.

**Frontend tests**

- Auth/session role guards
- Doctor search/pagination
- Availability slot rendering
- Booking/cancel/reschedule
- Password reset
- Admin doctor/availability forms
- Loading/empty/error states
- Mobile navigation

**Backend regression**

```powershell
python -m unittest discover
```

**Frontend checks**

```powershell
cd frontend
npm run test
npm run build
```

**Browser smoke matrix**

1. Patient: search → profile → slot → booking → cancellation
2. Doctor: login → filter → status update
3. Admin: login → doctor management → availability → appointment cancellation
4. Forgot password → reset password
5. Receipt PDF download

**Exit criteria**

- Critical suites pass.
- No role/ownership regression.
- No console/runtime errors.
- Booking double-submit aur stale slot cases safe hon.

**Completion evidence:** `npm run test` passes (13 files, 69 tests), `npm run build` passes, and `python -m unittest discover` passes (77 tests, 3 opt-in MySQL tests skipped). Existing focused tests cover auth/role guards, doctor search and availability, patient booking/cancel/reschedule/receipt links, doctor status updates, admin workflows, reset-password, loading/error/empty states, stale responses, and duplicate-submit protection. The mocked browser matrix completed patient search → profile → booking → cancellation and PDF receipt response, doctor status update, admin availability → appointment cancellation, and forgot-password → reset-password; no real mutations were made and there were no frontend runtime exceptions. Expected 401 responses were returned for signed-out session checks. `git diff --check` is clean.

**Suggested commit:** `test: verify react migration workflows`

---

## Phase 10 — Production integration

**Objective:** React build ko Flask deployment ke saath integrate karna.
**Status:** Complete.

**Recommended simple deployment**

1. React production build `app/static/react` mein emit ho, `/static/react/` base path ke saath.
2. Flask SPA index aur static asset routes same origin se serve kare.
3. API routes static catch-all se pehle registered rahen; unknown API/static requests SPA shell na paayen.
4. React Router ke unknown public routes ke liye Flask SPA fallback add ho.
5. Existing CSP `script-src 'self'` aur local generated assets ke saath work kare.
6. Same-origin cookies, role checks, reset-token no-cache headers, and CSRF flow production mein preserve hon.
7. Production preflight built index/assets verify kare; HTTP smoke test deep-route refresh and JS/CSS delivery verify kare.

**Alternative**

React aur Flask ko different origins par serve karne se extra CORS, cookie `SameSite`, `Secure` aur CSRF decisions required honge. Initial migration ke liye same-origin recommended hai.

**Production build commands**

```powershell
cd frontend
npm ci
npm run build
cd ..
python -m scripts.check_production
python -m unittest discover
```

Vite writes the generated bundle directly to `app/static/react`; include these generated files in the deployment revision so Python-only hosts do not need Node.js at runtime. Run `python -m scripts.check_http_smoke --base-url http://127.0.0.1:8000` against a running Waitress instance to verify the homepage, direct client-route refresh, built assets, and API health.
**Exit criteria**

- Waitress se built SPA aur API dono serve hon.
- Login/session/CSRF production config mein work kare.
- Browser refresh React routes par 404 na de.
- Static assets CSP/security headers ke saath load hon.

**Completion evidence:** Vite builds hashed JavaScript/CSS assets directly into `app/static/react` with `/static/react/` URLs. Flask serves the React shell for migrated routes and public client routes while preserving server-side dashboard role checks, API-first routing, JSON API 404s, static-asset 404s, the existing CSP/security headers, and no-store reset-token responses. Production preflight verifies the index and referenced bundles; the HTTP smoke script verifies direct-route refresh, JS/CSS delivery, API health/errors, and same-origin CSRF/session-cookie behavior. `npm run build` passes, `npm run test` passes (13 files, 69 tests), `python -m unittest discover` passes (79 tests, 3 opt-in MySQL tests skipped), production preflight passes with valid temporary test configuration, and the Waitress HTTP smoke checks pass.

**Suggested commit:** `feat(deploy): serve react production build from flask`

---

## Phase 11 — Legacy removal aur handoff

**Objective:** Migration ke baad old frontend dependencies safely retire karna.
**Status:** Complete.

**Tasks**

1. Verify sab React routes old Flask HTML routes replace karte hain.
2. Remove legacy Jinja templates after retaining the historical route/API inventory.
3. Remove legacy `app/static/js/*.js` after browser/full test pass.
4. Remove legacy `style.css` after Tailwind-only verification.
5. Update README run/deploy commands and current architecture.
6. Confirm no fixed demo credentials or untracked screenshots are required for handoff.
7. Verify backup and rollback guidance; this phase does not change the database schema.

**Exit criteria**

- No runtime dependency on Jinja pages or legacy JavaScript.
- README me React + Flask run/deploy steps clear hon.
- Rollback previous Flask bundle par possible ho.
- Demo/resume summary updated ho.

**Completion evidence:** All browser routes now use the React shell; server-side role checks and API ownership/CSRF checks remain authoritative. Removed the unused legacy Jinja screen/error templates, vanilla JavaScript assets, and stylesheet. Forbidden and unexpected page errors now return generic plain-text responses without a Jinja dependency. The baseline document remains as a historical API/screen inventory; README documents React build/deploy, generated assets, tests, and rollback steps. No static demo credentials or screenshot files are part of the repository; local sample credentials are generated by the database setup command, and production seeding remains disabled. No database or schema changes were made. Validation: `npm run test` (13 files, 69 tests), `npm run build`, `python -m unittest discover`, production preflight, Waitress HTTP smoke checks, and `git diff --check`.

**Suggested commit:** `chore(frontend): remove legacy Flask templates and assets`

---

## Security checklist for every React phase

- Mutations ke liye CSRF token required
- Session cookies `HttpOnly`; React JavaScript token ko cookie se read na kare
- `credentials: "same-origin"` aur SameSite policy preserve ho
- React role UI security ka replacement nahi; Flask role checks still authoritative hon
- API error messages sensitive/internal details reveal na karein
- Every ID route ownership/backend par enforce ho
- No `dangerouslySetInnerHTML` unless sanitized and explicitly necessary
- PDF links authenticated ownership route use karein
- Open redirect/`next` URL validation preserve ho
- CSP aur security headers React assets ke saath remain functional hon

## Testing ratio

- 60% backend plus integration regressions
- 25% React component/unit tests
- 15% browser smoke/end-to-end tests

## Recommended execution order

1. Phase 0 — Baseline
2. Phase 1 — React/Tailwind foundation
3. Phase 2 — API/auth
4. Phase 3 — Doctor discovery
5. Phase 4 — Auth recovery
6. Phase 5 — Patient
7. Phase 6 — Doctor
8. Phase 7 — Admin
9. Phase 8 — UI cleanup
10. Phase 9 — Tests
11. Phase 10 — Production
12. Phase 11 — Handoff

Har phase ke baad ek focused commit aur test run required hai. Ek page complete hone ke baad hi next page/feature par jana.
