# MediSlot — Clinic / Lab Appointment System

MediSlot is a mobile-first clinic and lab appointment booking project built with HTML, CSS, JavaScript, Tailwind CSS, Python/Flask REST APIs, and MySQL.

## Requirements

- Python 3.10 or newer
- MySQL Server 8.0 or newer
- Git

## Run locally

Open PowerShell in the project folder and run:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `.env` with a private random `SECRET_KEY` and the credentials for your local MySQL installation. Never commit `.env`.

Start the Flask app:

```powershell
python run.py
```

Open <http://127.0.0.1:5000/>. The `/api/v1/health` endpoint should return `{"status": "ok"}`.

## MySQL setup

Install and start MySQL Server locally. Create a database named `medislot` (or update `MYSQL_DATABASE` in `.env`). Database tables and the Flask connection will be added in the database phase of the roadmap.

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
  templates/
tests/
run.py
requirements.txt
.env.example
ROADMAP.md
PROJECT_SPEC.md
```

See [ROADMAP.md](ROADMAP.md) to work through the project one phase at a time. Phase 1 product requirements and API/UI blueprint are in [PROJECT_SPEC.md](PROJECT_SPEC.md).

Run the test suite with:

```powershell
python -m unittest discover
```
