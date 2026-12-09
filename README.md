# MediSlot — Clinic / Lab Appointment System

MediSlot is a mobile-first clinic and lab appointment booking project built with React, Tailwind CSS, Python/Flask REST APIs, and MySQL. Flask serves the production React application and API from the same origin, preserving session-cookie and CSRF behavior.

## Requirements

- Python 3.10 or newer
- Node.js 22.12 or newer and npm (to rebuild the frontend)
- MySQL Server 8.0.16 or newer (for enforced `CHECK` constraints)
- Git

## Run locally

Open PowerShell in the project folder and run:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `.env` with a private random `SECRET_KEY` (at least 32 characters) and the credentials for your local MySQL installation. Generate a key with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Never commit `.env`. Keep `SESSION_COOKIE_SECURE=0` for local HTTP; enable it in production when serving over HTTPS.

Build the React application into `app/static/react`:

```powershell
Push-Location frontend
npm ci
npm run build
Pop-Location
```

The generated files are part of the deployable Flask application. Rebuild and include the updated `app/static/react` files whenever frontend source changes; production servers do not need Node.js when those files are present.

Start the Flask app:

```powershell
python run.py
```

Open <http://127.0.0.1:5000/>. The `/api/v1/health` endpoint should return `{"status": "ok"}`.

## Authentication

Patient registration is available at `/register`; sign-in is at `/login`. New passwords must be 12-128 characters and include uppercase, lowercase, and a number; special characters are optional. Existing passwords remain valid for sign-in. Doctor and admin accounts are provisioned separately. Successful sign-in opens the account's role-specific dashboard. Patients can manage bookings at `/dashboard/patient`; admins can manage doctor profiles and weekly availability at `/dashboard/admin/doctors`.

The API uses a signed Flask session cookie and requires a CSRF token for state-changing API requests. Session cookies are `HttpOnly` and `SameSite=Lax`; set `SESSION_COOKIE_SECURE=1` when deploying over HTTPS.

Users can request a password reset from the sign-in page. Reset links are sent by SMTP, expire after one hour, and are invalidated after use. Configure `EMAIL_ENABLED=1`, SMTP credentials, and the canonical `PUBLIC_BASE_URL`; production preflight requires these settings and an HTTPS URL. The reset endpoint returns the same response whether or not an active account uses the supplied email.

## Public doctor APIs

- `GET /api/v1/specialties` lists specialties.
- `GET /api/v1/doctors?q=asha&specialty_id=1&date=YYYY-MM-DD&page=1` searches active doctors. Results include pagination (12 doctors per page); the date filter uses working hours and excludes unavailable dates.
- `GET /api/v1/doctors/<doctor_id>` returns a public doctor profile.
- `GET /api/v1/doctors/<doctor_id>/availability?date=YYYY-MM-DD` returns open appointment slots with clinic-local times and ISO 8601 timestamps that include the timezone offset. Past, booked, break, and unavailable times are excluded.

## Patient pages

Visit `/` to search/filter doctors, `/doctors/<doctor_id>` to view a profile and select an available time, and `/login` or `/register` for patient authentication. Patients can book a selected time and view, cancel, or reschedule upcoming appointments at `/dashboard/patient`.

## Doctor dashboard

Signed-in doctor accounts can open `/dashboard/doctor` to filter appointments by date and status, view patient details, and mark eligible booked visits as completed or no-show. Doctor requests are scoped by the signed-in doctor's profile.

## Admin dashboard

Signed-in admins can open `/dashboard/admin` for a 30-day appointment summary and doctor breakdown. `/dashboard/admin/doctors` manages doctor profiles and availability, while `/dashboard/admin/appointments` provides date/status/doctor/name filters and appointment cancellation.

## Confirmation email and PDF receipt

Booking confirmation and password reset emails use SMTP when `EMAIL_ENABLED=1` and the `SMTP_*` values in `.env` are configured. Email delivery failure is logged without changing a successful appointment booking. Patients can download a PDF receipt from `/dashboard/patient` or immediately after confirming a booking. The PDF route is ownership-scoped and requires patient authentication.

## MySQL setup

Install and start MySQL Server locally. Set the MySQL credentials in `.env`, then run the schema and development sample data setup from the project root:

```powershell
python -m database.setup_db
```

The MySQL account in `.env` must be able to create the configured database and its tables. If using the local `root` account, enter its password as `MYSQL_PASSWORD`; never commit or share the `.env` file.

Use `python -m database.setup_db --schema-only` to create the database and tables without sample records. The seed creates local demo patient, doctor, and admin accounts with a randomly generated password printed once by the setup command. Store it securely; running the setup again rotates that password. Never use seeded accounts in production.

## Project structure

```text
app/
  api/
    __init__.py
  config.py
  db.py
  __init__.py
  static/
    css/
    js/
    react/
  templates/
frontend/
  src/
database/
  setup_db.py
  schema.sql
  seed.sql
scripts/
  check_production.py
  create_admin.py
tests/
run.py
wsgi.py
requirements.txt
.env.example
ROADMAP.md
PROJECT_SPEC.md
```

See [ROADMAP.md](ROADMAP.md) to work through the project one phase at a time. Phase 1 product requirements and API/UI blueprint are in [PROJECT_SPEC.md](PROJECT_SPEC.md).
For the React/Tailwind frontend migration, follow [REACT_MIGRATION_ROADMAP.md](REACT_MIGRATION_ROADMAP.md).
The pre-migration API and UI behavior baseline is documented in [REACT_MIGRATION_BASELINE.md](REACT_MIGRATION_BASELINE.md).

Run the frontend checks and backend suite with:

```powershell
Push-Location frontend
npm run test
npm run build
Pop-Location
python -m unittest discover
```

The test suite covers authentication, role-protected dashboards/APIs, appointment ownership and lifecycle, booking conflicts, admin reports, email/PDF behavior, error handling, CSRF protection, and parameterized search inputs. Production responses include basic browser security headers; deploy only with a private secret and HTTPS.

Run opt-in live MySQL integration checks against the configured database:

```powershell
$env:MEDISLOT_RUN_LIVE_DB_TESTS="1"
python -m unittest tests.test_live_mysql
Remove-Item Env:MEDISLOT_RUN_LIVE_DB_TESTS
```

Run basic HTTP smoke checks against a running server:

```powershell
python -m scripts.check_http_smoke --base-url http://127.0.0.1:8000
```

## Production deployment

1. Copy `.env.production.example` to `.env` on the server and replace every secret/example value, including `PUBLIC_BASE_URL`, `SMTP_HOST`, and `SMTP_FROM`. Enable SMTP email with `EMAIL_ENABLED=1` and configure the provider credentials.
2. Keep `FLASK_DEBUG=0`, set `SESSION_COOKIE_SECURE=1`, and use a private MySQL application account.
3. Apply the database schema with `python -m database.setup_db --schema-only`.
4. Before deploying frontend source changes, build the React bundle and include the generated files in `app/static/react`:

```powershell
Push-Location frontend
npm ci
npm run build
Pop-Location
```

The Flask production preflight verifies that the React index and its JavaScript/CSS bundles are present. A deployment that already contains these generated files does not need Node.js at runtime.

5. Create a production admin without seed accounts:

```powershell
python -m scripts.create_admin --generate-password
```

6. Run the preflight check:

```powershell
python -m scripts.check_production
```

7. Create a database backup before schema or application changes:

```powershell
mysqldump --host=127.0.0.1 --port=3306 --user=medislot_app --routines --single-transaction medislot > medislot-backup.sql
```

Store the backup outside the repository. Before restoring, stop the application and stop acceptance of new bookings.

8. Start locally or on a Windows host with Waitress:

```powershell
python -m pip install -r requirements.txt
waitress-serve --host=0.0.0.0 --port=8000 wsgi:app
```

After starting the server, verify the React app, a direct route refresh, built assets, and the API:

```powershell
python -m scripts.check_http_smoke --base-url http://127.0.0.1:8000
```

Rollback procedure:

1. Stop the Waitress process.
2. Stop or redirect traffic at the reverse proxy.
3. Restore the application to the previous verified version.
4. Restore the matching database backup only if the deployment schema changed.
5. Re-copy the previous private `.env` configuration.
6. Run the preflight check and HTTP smoke check.
7. Resume traffic only after booking and sign-in smoke tests pass.

On a reverse-proxy host, terminate HTTPS at the proxy, set the forwarded base URL correctly, and keep MySQL/SMP credentials only in the host's secret environment. Do not deploy seeded demo accounts or `.env` files.
