# MediSlot React Migration Baseline

Captured on 2026-12-09 from branch `migration/react-tailwind`, before migrating existing screens.

This is a historical record of the pre-migration implementation. The legacy templates, vanilla JavaScript, and stylesheet listed below were removed after React production integration in Phase 11; the API contract and workflow observations remain useful as baseline documentation.

## Verification

- `python -m unittest discover` — 76 tests passed; 3 opt-in live MySQL tests skipped.
- `/api/v1/health` — returns `{"status":"ok"}`.
- Flask pages and API routes inspected; homepage, sign-in, password recovery, and doctor-profile screens manually opened in a browser.
- Desktop homepage, sign-in, and doctor-profile plus 375px mobile homepage visual captures were taken in the migration session.
- At 375px the homepage had no horizontal overflow. Search controls had associated labels; the sign-in form had labeled required email/password controls. The homepage has a skip link, semantic header/main/footer landmarks, and live status regions. Keyboard Tab focus reached the home link on sign-in; the skip link is visually hidden until focused on the homepage.
- Appointment results and specialty filters loaded on the local baseline. This is a local development observation, not a production-data assertion.

The first full test run found one environment-dependent test failure: the repository `.env` enabled password-reset email, while `test_password_reset_request_requires_email_configuration` assumed it was disabled. The authentication test fixture now sets `EMAIL_ENABLED=False` explicitly; tests that need email enabled turn it on explicitly. The full suite then passed.

The migration branch is active. The worktree also contains already-staged Phase 1 frontend files and staged user-managed `zz/` additions/file moves. Those changes were preserved; no reset, clean, stash, commit, or push was performed.

## Screen and existing JavaScript inventory

| Screen / route | Existing template | Existing behavior script | Main API areas |
|---|---|---|---|
| Doctor search `/` | `index.html` | `doctor-search.js`, `api.js` | specialties, doctor search |
| Doctor profile `/doctors/:doctorId` | `doctor_profile.html` | `doctor-profile.js`, `api.js` | doctor detail, availability, booking, receipt |
| Sign in `/login` | `login.html` | `auth.js` | CSRF, login, current user |
| Registration `/register` | `register.html` | `auth.js` | CSRF, registration |
| Request password reset `/forgot-password` | `forgot_password.html` | `auth.js` | CSRF, password-reset request |
| Confirm password reset `/reset-password/:token` | `reset_password.html` | `auth.js` | CSRF, reset confirmation |
| Patient appointments `/dashboard/patient` | `patient_appointments.html` | `patient-appointments.js`, `auth.js` | patient appointments, cancellation, reschedule, receipt |
| Doctor dashboard `/dashboard/doctor` | `doctor_dashboard.html` | `doctor-dashboard.js`, `auth.js` | doctor appointments and status |
| Admin dashboard `/dashboard/admin` | `admin_dashboard.html` | `admin-dashboard.js`, `auth.js` | appointment reports |
| Admin appointment manager `/dashboard/admin/appointments` | `admin_appointments.html` | `admin-appointments.js`, `auth.js` | admin appointments, doctors, cancellation |
| Admin doctor manager `/dashboard/admin/doctors` | `admin_doctors.html` | `admin-doctors.js`, `auth.js` | admin specialties and doctor CRUD |
| Doctor availability editor `/dashboard/admin/doctors/:doctorId/availability` | `doctor_availability.html` | `doctor-availability.js`, `auth.js` | doctor availability read/replace |

At capture time, `403.html` and `500.html` were backend-rendered error responses, not separate product screens. Phase 11 replaced these Jinja responses with generic plain-text errors.

## API contract map

All API routes are under `/api/v1`. Successful responses are JSON except the receipt endpoint, which returns a PDF. Standard API errors are:

```json
{
  "error": {
    "code": "error_code",
    "message": "Safe user-facing message",
    "fields": {}
  }
}
```

`fields` is optional. Mutating requests use the Flask session cookie and require `X-CSRF-Token`; obtain the token from `GET /api/v1/auth/csrf`. Keep API requests same-origin in the initial React deployment. The session cookie is HTTP-only and SameSite=Lax. Flask role/ownership checks remain authoritative; React route guards are only a UI layer.

| Endpoint(s) | Auth | Request/query | Success response |
|---|---|---|---|
| `GET /health` | Public | — | `{status}` |
| `GET /specialties` | Public | — | `{specialties: [...]}` |
| `GET /doctors` | Public | Optional `q`, `specialty_id`, `date`, `page` | `{doctors: [...], pagination: {...}}` |
| `GET /doctors/:id` | Public | — | `{doctor}` |
| `GET /doctors/:id/availability` | Public | Required `date=YYYY-MM-DD` | `{doctor_id, date, timezone, duration_minutes, slots}` |
| `GET /auth/csrf` | Session | — | `{csrf_token}`; `Cache-Control: no-store` |
| `POST /auth/register` | Public + CSRF | JSON `full_name`, `email`, `password`, optional `phone` | `201 {user}`; public registration always creates a patient |
| `POST /auth/login` | Public + CSRF | JSON `email`, `password` | `{user, csrf_token, redirect_url}`; establishes session |
| `POST /auth/logout` | Signed-in + CSRF | — | `{message}`; clears session |
| `GET /auth/me` | Signed-in | — | `{user}` |
| `POST /auth/password-reset` | Public + CSRF | JSON `email` | `{message}` with generic response; `503` if email is disabled |
| `POST /auth/password-reset/confirm` | Public + CSRF | JSON `token`, `password` | `{message}`; clears session |
| `POST /appointments` | Patient + CSRF | JSON doctor, start time, optional reason | `201 {appointment, notification, message}` |
| `GET /appointments` | Patient | Optional `period`, `status`, `date`, `page` | `{appointments, period, timezone, pagination}` |
| `GET /appointments/:id` | Owning patient | — | `{appointment}` |
| `PATCH /appointments/:id` | Owning patient + CSRF | JSON replacement `start_at` | `{appointment, message}` |
| `POST /appointments/:id/cancel` | Owning patient or admin + CSRF | — | `{appointment, message}` |
| `GET /appointments/:id/receipt.pdf` | Owning patient | — | PDF response |
| `GET /doctor/appointments` | Doctor | Required `date`; optional `status`, `page` | `{appointments, date, status, timezone, pagination}` |
| `PATCH /doctor/appointments/:id/status` | Owning doctor + CSRF | JSON `status` (`completed` or `no_show`) | `{appointment, message}` |
| `GET /admin/specialties` | Admin | — | `{specialties: [...]}` |
| `GET /admin/doctors` | Admin | — | `{doctors: [...]}` |
| `POST /admin/doctors` | Admin + CSRF | JSON doctor details | `201 {doctor}` |
| `GET /admin/doctors/:id` | Admin | — | `{doctor}` |
| `PATCH /admin/doctors/:id` | Admin + CSRF | JSON partial doctor details | `{doctor}` |
| `GET /admin/doctors/:id/availability` | Admin | — | `{doctor_id, weekly_hours, unavailable_dates}` |
| `PUT /admin/doctors/:id/availability` | Admin + CSRF | JSON full schedule replacement | `{doctor_id, weekly_hours, unavailable_dates}` counts |
| `GET /admin/appointments` | Admin | Date range, optional status/doctor/query/page | `{appointments, from_date, to_date, timezone, pagination}` |
| `GET /admin/reports/appointments` | Admin | Date range, optional doctor | Report totals and breakdowns by date/doctor |

Mutations must preserve backend validation, ownership, scheduling/timezone behavior, duplicate-booking protection, and conflict responses. Do not copy authorization rules only into the React app.

## Migration baseline gates

- Keep the working Flask/MySQL app as the backend.
- Replace one screen at a time; compare each migrated screen against the browser captures and existing route behavior.
- Keep this API contract stable unless a separate API change is explicitly needed and tested.
- Re-run `python -m unittest discover` before and after each migration batch.
