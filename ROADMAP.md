# Clinic / Lab Appointment System — Project Roadmap

Hum is project ko **ek phase ek baar** karke complete karenge. Har phase ke end par verification checklist aur Git commit suggestion diya jayega. Agle phase par tabhi badhenge jab tum bolo.

## Tumhare skills ke hisaab se tech stack

- **Frontend:** HTML, CSS, JavaScript, Tailwind CSS
- **Backend:** Python + Flask, Flask REST APIs
- **Database:** MySQL (SQL queries aur CRUD ke saath)
- **Tools:** Git, GitHub, VS Code
- **Core concepts:** OOP, CRUD, responsive aur mobile-first design

Project Flask ke `templates/` aur `static/` folders use karega. Flask HTML pages serve karega aur JavaScript `fetch()` ke zariye `/api/v1/...` REST endpoints call karega. Database ke liye `mysql-connector-python` aur parameterized SQL queries use karenge, taaki MySQL aur CRUD achchhi tarah samajh aaye. Is roadmap mein React, Node.js, TypeScript ya ORM ki zaroorat nahi hai.

## Phase-by-phase roadmap

### Phase 0 — Project foundation — Complete

Git repository initialize karna, Python virtual environment, Flask install, folder structure, `requirements.txt`, `.env.example`, `.gitignore`, basic README aur local MySQL setup.

**Complete jab:** Flask app VS Code terminal se run ho, MySQL local machine par available ho, aur secrets Git mein track na hon.  
**Suggested commit:** `chore: initialize flask clinic booking project`

### Phase 1 — Requirements aur UI blueprint — Complete

Patient, doctor aur admin ke user flows; pages ki list; basic wireframes; database entities; REST API routes aur booking rules define karna.

**Complete jab:** har role ke screens, main flows aur API responsibilities clear hon. Project decisions [`PROJECT_SPEC.md`](PROJECT_SPEC.md) mein documented hain.
**Suggested commit:** `docs: define clinic booking flows and api plan`

### Phase 2 — Flask app aur REST API foundation — Complete

Flask app structure, configuration, templates/static setup, reusable database connection helper, JSON error responses aur health endpoint banana.

**Complete jab:** HTML page render ho, `/api/v1/health` JSON return kare, aur errors consistent hon. Flask routes, database connection helper, and API error handling are implemented and covered by tests.
**Suggested commit:** `feat(api): add flask app and rest api foundation`

### Phase 3 — MySQL schema aur CRUD foundation — Complete

Users, doctor profiles, specialties, availability rules, unavailable dates aur appointments ke tables banana. Schema SQL file aur development sample data add karna.

**Complete jab:** Flask se MySQL connect ho, tables create hon, aur sample records read/insert ho saken. Schema and seed data were applied to local MySQL and verified.
**Suggested commit:** `feat(db): add mysql schema and database helpers`

> **Scheduling note:** Available appointment times doctor ke working hours se calculate karenge. Booking save karte waqt MySQL transaction/locking ka use karke double-booking rokhenge.

### Phase 4 — Authentication aur roles — Complete

Patient registration/login/logout, password hashing, Flask session, aur patient/doctor/admin ke liye role-protected routes banana.

**Complete jab:** passwords hash hokar save hon aur har role sirf apne allowed pages/APIs access kar sake. Auth flows, CSRF protection, and role-specific dashboard access are implemented and verified.
**Suggested commit:** `feat(auth): add login and role-based access`

### Phase 5 — Doctor profiles aur availability CRUD — Complete

Admin ke liye doctor add/edit/deactivate karna; working hours, break times aur unavailable dates manage karna.

**Complete jab:** Admin UI aur role-protected APIs se doctor profiles aur schedules manage ho saken; invalid schedules reject hon aur future booked appointments schedule changes se conflict na karen. Doctor records history preserve karne ke liye deactivate hote hain, hard-delete nahi.

Admin doctor management pages, profile/availability APIs, validation, and MySQL-backed CRUD and booking-conflict checks are implemented and verified.
**Suggested commit:** `feat(schedule): manage doctor profiles and availability`

### Phase 6 — Doctor search aur availability APIs — Complete

Doctor list/search, specialty filters, date filters aur selected date ke available appointment times ke REST endpoints banana.

**Complete jab:** Public APIs active doctors ko search/filter aur paginate karen; selected date ke liye timezone-aware open slots return hon, booked/break/past times aur unavailable dates exclude hon.

Public specialty, doctor search/profile, and date-specific availability endpoints are implemented and verified with unit tests and MySQL-backed requests.
**Suggested commit:** `feat(api): add doctor search and availability endpoints`

### Phase 7 — Patient-facing responsive UI — Complete

HTML pages, CSS/Tailwind styling, mobile-first navigation, registration/login forms, doctor search, doctor details aur available-time selection.

**Complete jab:** Patient mobile aur desktop par doctors search/filter kar sake, profile dekh sake, aur date ke open times select kar sake. Booking Phase 8 tak reserve/save nahi hoti.

Responsive patient search, profile, and slot-selection pages are implemented and verified in desktop/mobile browser views. Registration and sign-in remain available from the patient navigation.
**Suggested commit:** `feat(ui): add responsive patient pages`

### Phase 8 — Booking, cancellation aur rescheduling — Complete

JavaScript `fetch()` se REST APIs connect karna. Booking confirmation, upcoming/past appointments, cancel aur reschedule flows banana.

**Complete jab:** patient UI se appointment lifecycle complete ho aur same doctor/time par duplicate booking na ho. Patient booking, appointment history, cancellation, and rescheduling APIs/UI are implemented and verified with unit tests, MySQL-backed integration checks, and a browser end-to-end flow.
**Suggested commit:** `feat(appointments): add patient booking workflows`

### Phase 9 — Doctor dashboard — Complete

Aaj ke appointments, date filters, appointment details aur appointment status update karne ke pages/APIs banana.

**Complete jab:** doctor apne appointments hi dekh aur manage kar sake. Doctor-scoped date/status APIs, patient details, pagination, completed/no-show status updates, and the responsive doctor dashboard are implemented and verified.
**Suggested commit:** `feat(doctor): add daily appointment dashboard`

### Phase 10 — Admin dashboard aur reports — Complete

Doctor management, appointment list/search/filter, aur date/status/doctor ke hisaab se basic reports banana.

**Complete jab:** admin ke CRUD workflows aur reports sahi data dikhayen; non-admin users admin features access na kar saken. Admin dashboard, appointment search/filter/cancellation UI, doctor/status/date reporting, and role-protected APIs are implemented and verified.
**Suggested commit:** `feat(admin): add management dashboard and reports`

### Phase 11 — Notifications aur receipt polish — Complete

Booking confirmation email aur appointment receipt/PDF add karna. Ye optional features core booking stable hone ke baad karenge.

**Complete jab:** receipt sahi appointment details dikhaye aur email failure se booking ka result galat report na ho. Optional SMTP confirmation email, safe failure reporting, patient-owned PDF receipt download, and in-booking/dashboard receipt links are implemented and verified.
**Suggested commit:** `feat(notifications): add email and appointment receipt`

### Phase 12 — Testing, security aur UI polish — Complete

Python `unittest` se important functions/API flows test karna; input validation, SQL injection protection, role checks, CSRF, responsive layout, accessibility aur error states verify karna.

**Complete jab:** critical booking/auth flows test hon, SQL queries parameterized hon, aur mobile UI usable ho. Full unit suite, cross-role and ownership coverage, CSRF protection, parameterized search coverage, security headers, responsive templates, and safe error responses are implemented and verified.
**Suggested commit:** `test: cover critical clinic booking flows`

### Phase 13 — Deployment aur handoff — Complete

Production configuration, hosted deployment, database setup, safe admin account creation, README, screenshots/demo instructions aur resume-ready project summary.

**Complete jab:** deployed project usable ho aur README se doosra developer app locally chala sake. A WSGI entry, Waitress production runner, production environment template, production preflight checker, safe admin-account CLI, setup/run/deployment documentation, and final handoff checks are implemented.
**Suggested commit:** `docs: add deployment guide and project handoff`

## Har phase ka working rule

1. Ek phase select karenge; uske scope se bahar nahi jayenge.
2. Implementation ke baad us phase ke relevant checks/tests chalayenge.
3. Phase checklist pass hone par commit suggestion diya jayega; commit tumhari confirmation ke baad hoga.
4. Commit message format: `type(scope): short description`.

**Shuru karne ke liye:** `Phase 0 start` likho.
