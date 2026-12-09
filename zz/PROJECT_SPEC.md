# MediSlot — Requirements and UI/API Blueprint

This document records the Phase 1 product decisions for the first usable MediSlot release. The implementation stack is HTML, CSS, JavaScript, Tailwind CSS, Flask REST APIs, and MySQL.

## 1. Product scope

MediSlot lets patients find doctors, see available appointment times, and manage appointments. Doctors manage their own daily appointments; admins manage doctors, availability, appointments, and basic reports.

**MVP scope decision:** The first release handles doctor consultations. Lab test booking is a follow-up feature, not part of this MVP, because it needs a test catalogue and lab-specific scheduling workflow. Keep the product structure extensible, but finish and verify clinic booking first.

### Roles and permissions

| Role | Main capabilities |
| --- | --- |
| Patient | Register and sign in; browse/search doctors; view availability; book, view, reschedule, and cancel own appointments. |
| Doctor | Sign in; view own appointments by day/date; view the patient and appointment details needed for the visit; mark an appointment completed or no-show. |
| Admin | Manage doctor accounts/profiles and availability; view and filter all appointments; manage appointment status; view basic reports. |

- Public registration creates patient accounts only.
- Admin accounts are provisioned privately; users cannot select an admin role during registration.
- Doctor accounts are created by an admin.
- Users can only access records allowed by their role and ownership.
- New passwords must contain 12-128 characters, including uppercase, lowercase, and a number (special characters are optional). Existing passwords remain valid for sign-in. Passwords are stored as Werkzeug-generated hashes, never as plaintext.
- Authenticated requests use a signed Flask session cookie. Session cookies are `HttpOnly` and `SameSite=Lax`; use the `Secure` cookie flag when deployed over HTTPS.
- Mutating API requests include the session's CSRF token in the `X-CSRF-Token` header.

## 2. Main user flows

### Patient

1. Register or sign in.
2. Search doctors by name or specialty; optionally filter by date.
3. Open a doctor profile and select an available date/time.
4. Confirm booking and see the appointment details.
5. View upcoming or past appointments.
6. Cancel an upcoming appointment or reschedule it by choosing another available time.

### Doctor

1. Sign in.
2. Open the dashboard, defaulted to today's appointments.
3. Change the date and view appointment/patient details.
4. Mark an eligible appointment completed or no-show.

### Admin

1. Sign in to the admin dashboard.
2. Create, edit, activate, or deactivate doctor profiles.
3. Set doctors' weekly working hours, appointment duration, and unavailable dates.
4. Search/filter appointments by date, doctor, patient, or status.
5. View basic appointment totals for a date range and optionally by doctor/status.

## 3. Screen and page blueprint

Pages are rendered with Flask templates. JavaScript uses `fetch()` for actions and data that should not require a full page reload.

| Page | Access | Main content/actions |
| --- | --- | --- |
| Home / doctor search | Public | Intro, doctor search, specialty/date filters, doctor cards. |
| Doctor profile | Public | Name, specialty, consultation details, available dates/times. |
| Register | Public | Patient registration form and validation messages. |
| Sign in | Public | Email/password form and validation messages. |
| Patient appointments | Patient | Upcoming/past appointment list; view, cancel, reschedule. |
| Patient booking confirmation | Patient | Doctor, date/time, status, and appointment reference. |
| Doctor dashboard | Doctor | Today's appointments, date selector, patient details, status actions. |
| Admin dashboard | Admin | Summary counts, date range, and links to management pages. |
| Doctor management | Admin | Doctor list/search and create/edit/activate/deactivate forms. |
| Doctor availability | Admin | Weekly working hours, appointment duration, unavailable dates. |
| Appointment management | Admin | Searchable/filterable appointment list and allowed status actions. |
| Basic reports | Admin | Appointment counts by date range, doctor, and status. |

### Low-fidelity mobile wireframes

```text
HOME / DOCTOR SEARCH
+--------------------------------+
| MediSlot                 [Menu]|
| Book a clinic visit            |
| [Doctor or specialty       ]   |
| [Specialty v] [Date       ]   |
| [ Search doctors             ]|
| Available doctors              |
| [Photo] Dr. Name      [View]   |
|        Specialty               |
|        Next slot: 10:30 AM     |
+--------------------------------+

DOCTOR / BOOK A VISIT
+--------------------------------+
| [< Back] Doctor profile        |
| Dr. Name · Specialty           |
| Consultation details           |
| Choose a date                  |
| [Today] [Tomorrow] [Other date]|
| Available times                |
| [10:00] [10:30] [11:00]        |
| Selected: date, time           |
| [ Confirm appointment        ] |
+--------------------------------+

ROLE DASHBOARD
+--------------------------------+
| MediSlot       Dashboard [Menu]|
| Today [<] 04 Dec 2026 [>]      |
| 9:00  Patient name  [Booked]   |
|       [Details] [Complete]      |
| 9:30  Patient name  [Booked]   |
|       [Details] [No-show]       |
+--------------------------------+
```

### Mobile-first layout notes

- Start with a single-column layout, readable form controls, and touch-friendly buttons.
- Keep patient booking steps short and show selected doctor/date/time before confirmation.
- Use responsive navigation and allow appointment tables to become cards or horizontally scroll where appropriate.
- Every form should have labels, validation feedback, loading feedback, and a useful empty state.

## 4. REST API blueprint

Base path: `/api/v1`. Responses use JSON. Authenticated browser requests use the Flask session; JavaScript sends same-origin requests. Mutating requests must use the application's CSRF protection when it is implemented.

### Authentication

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /auth/csrf` | Public | Issue a session-bound CSRF token for browser requests. |
| `POST /auth/register` | Public | Create a patient account. |
| `POST /auth/login` | Public | Sign in and establish a session. |
| `POST /auth/logout` | Authenticated | End the current session. |
| `GET /auth/me` | Authenticated | Return the signed-in user's safe profile and role. |

### Doctors and availability

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /doctors` | Public | Search active doctors; filters: `q` (name/specialty), `specialty_id`, `date` (scheduled that day), and `page`; results are paginated. |
| `GET /doctors/<doctor_id>` | Public | Get an active doctor's public profile. |
| `GET /doctors/<doctor_id>/availability?date=YYYY-MM-DD` | Public | Return open appointment start times for a date, excluding past, booked, break, and unavailable times. |
| `GET /specialties` | Public | List specialties used by the search filter. |
| `GET /admin/specialties` | Admin | List specialties for doctor profile forms. |
| `GET /admin/doctors` | Admin | List doctors, including inactive profiles. |
| `POST /admin/doctors` | Admin | Create a doctor account/profile. |
| `GET /admin/doctors/<doctor_id>` | Admin | Read a doctor profile. |
| `PATCH /admin/doctors/<doctor_id>` | Admin | Update profile or active state. |
| `GET /admin/doctors/<doctor_id>/availability` | Admin | Read weekly hours and unavailable dates. |
| `PUT /admin/doctors/<doctor_id>/availability` | Admin | Replace that doctor's weekly hours/unavailable dates. |

### Appointments

| Method and path | Access | Purpose |
| --- | --- | --- |
| `POST /appointments` | Patient | Book an available doctor/time. |
| `GET /appointments` | Patient (Phase 8); Doctor/Admin dashboards in later phases | List the signed-in patient's own appointments with period, status, clinic-local date, and pagination filters. |
| `GET /appointments/<appointment_id>` | Owning Patient (Phase 8); Doctor/Admin access in later phases | Read an appointment only when role and ownership permit. |
| `PATCH /appointments/<appointment_id>` | Owning Patient | Reschedule an upcoming appointment to an available time. |
| `POST /appointments/<appointment_id>/cancel` | Owning Patient/Admin | Cancel an eligible upcoming appointment. |
| `PATCH /appointments/<appointment_id>/status` | Owning Doctor/Admin (later phase) | Mark as completed or no-show, subject to status rules. |
| `GET /doctor/appointments` | Doctor | List appointments for the signed-in doctor, filtered by clinic-local date and optional status, with pagination. |
| `PATCH /doctor/appointments/<appointment_id>/status` | Owning Doctor | Mark a started booked appointment as completed or no-show. |
| `GET /appointments/<appointment_id>/receipt.pdf` | Owning Patient | Download a PDF receipt containing the appointment reference and clinic details. |

Phase 8 implements patient booking, patient-scoped list/detail, rescheduling, and cancellation. The list supports `period=upcoming|past|all`, optional `status`, clinic-local `date`, and `page`; responses include timezone-aware timestamps and pagination metadata. Doctor appointment workflows and admin appointment management remain in their later roadmap phases.

### Admin reporting

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /admin/appointments` | Admin | Search/filter/paginate appointments by clinic-local date range, doctor, patient/doctor name, and status. |
| `GET /admin/reports/appointments?from=YYYY-MM-DD&to=YYYY-MM-DD` | Admin | Return appointment totals by status, by local date, and by doctor for the selected range and optional doctor filter. |

### API conventions

- Use `201 Created` for successful creation, `200 OK` for reads/updates, and `204 No Content` only when no response body is needed.
- Use `400` for malformed/invalid input, `401` for no authenticated session, `403` for insufficient role, `404` for missing or inaccessible resources, and `409` for an unavailable/conflicting booking.
- Error JSON shape: `{"error": {"code": "validation_error", "message": "Readable explanation", "fields": {}}}`. `fields` may be omitted when not relevant.
- Never return password hashes or private account fields.
- Lists should be bounded/paginated; do not return every appointment for large date ranges.
- Public doctor search returns at most 12 doctors per page. Its date filter matches active doctors with working hours and no closure on that date; the availability endpoint determines which actual slots remain open.
- Availability requests require one valid `YYYY-MM-DD` date and return local `start_time` values plus ISO 8601 `start_at` values with the clinic timezone offset.

### Security and verification conventions

- Every mutating API request requires a session-bound CSRF token.
- User-provided values are passed to MySQL as query parameters, never concatenated into SQL text.
- Role checks and patient/doctor ownership checks gate dashboards and appointment routes.
- API and HTML error responses avoid exposing private exceptions or stack traces.
- Browser responses set content type, frame, referrer, and content security headers.

## 5. Data model blueprint

The database phase will turn these entities into MySQL tables with primary keys, foreign keys, unique constraints, and indexes.

### `users`

- `id`, `full_name`, `email` (unique), `password_hash`, `role` (`patient`, `doctor`, `admin`), `phone` (optional), `is_active`, `created_at`, `updated_at`.
- A user with the doctor role has one doctor profile; patients own their appointments.

### `specialties`

- `id`, `name` (unique), `description` (optional).
- A specialty can be associated with multiple doctor profiles.

### `doctors`

- `id`, `user_id` (unique FK to users), `specialty_id` (FK), `bio` (optional), `consultation_fee` (optional), `appointment_duration_minutes`, `is_active`.
- Deactivating a doctor prevents new bookings but must not remove historical appointments.

### `doctor_availability`

- `id`, `doctor_id` (FK), `weekday`, `start_time`, `end_time`, `break_start`/`break_end` (optional), `is_available`.
- Store recurring weekly availability (`weekday`: 0=Monday through 6=Sunday). A doctor's schedule must not contain overlapping active windows for the same weekday.

### `doctor_unavailable_dates`

- `id`, `doctor_id` (FK), `unavailable_date`, `reason` (optional).
- A unique key on `(doctor_id, unavailable_date)` prevents duplicate closures for the same date.

### `appointments`

- `id`, `patient_id` (FK to users), `doctor_id` (FK), `start_at`, `end_at`, `status` (`booked`, `cancelled`, `completed`, `no_show`), `reason` (optional), `created_at`, `updated_at`.
- Index for doctor/time and patient/time lookups. Preserve cancelled appointments for history/reporting.

## 6. Booking and status rules

1. Times are interpreted in the clinic's configured local timezone (initial deployment default: `Asia/Kolkata`). The API accepts/returns ISO 8601 datetimes with an explicit offset; persist timestamps in UTC and display them in the clinic timezone.
2. Appointment duration comes from the doctor's configured duration. An appointment must fit wholly inside that doctor's working window and must not overlap a break or unavailable date.
3. Do not offer past appointment times or times for inactive doctors.
4. Only active patients can create bookings. Patients can view or change only their own appointments.
5. A booking is confirmed only after the server rechecks availability and saves it successfully. If another request has taken the time, return `409` and ask the patient to choose another time.
6. Prevent overlapping active (`booked`) appointments for the same doctor. Enforce this in an InnoDB transaction that serializes booking checks for that doctor (for example, lock the doctor row with `SELECT ... FOR UPDATE`, then check and insert/update); do not rely only on the browser or an earlier availability response.
7. Patient rescheduling keeps the same appointment record, validates the replacement time, and must not leave the patient with a lost booking if the update fails.
8. A patient may cancel a future booked appointment. A cancelled appointment does not block the time and remains visible in history.
9. A doctor/admin may mark a booked appointment completed or no-show; cancelled appointments cannot be completed, and completed/no-show appointments cannot be rescheduled or cancelled.
10. Admin doctor deactivation does not delete appointments. Existing bookings remain visible to patients/admins and can be resolved by an admin.
11. Admin schedule changes are rejected with `409` if they make any future booked appointment fall outside working hours, overlap a break, or land on an unavailable date.

## 7. Phase 1 completion checklist

- Patient, doctor, and admin permissions and main user flows are defined.
- MVP pages and mobile-first interaction expectations are listed.
- REST API route responsibilities and shared response conventions are defined.
- MySQL entities/relationships and appointment status values are outlined.
- Booking, cancellation, rescheduling, and double-booking rules are specified.

## 8. Deferred from the MVP

- Lab test catalogue and lab-specific booking flow.
- Email reminders beyond booking confirmation, online payments, and external calendar integration.
- Multi-clinic tenancy and multiple clinic timezones.
- Public doctor self-registration.

## 9. Deployment and handoff

- Production uses `wsgi:app` or `waitress-serve --call wsgi:app`.
- `FLASK_DEBUG=0`, HTTPS, a private 32-character secret, secure cookies, and private MySQL credentials are required.
- Run `python -m scripts.check_production` before starting the production server.
- Create production admins with `python -m scripts.create_admin --generate-password`; never use demo accounts in production.
