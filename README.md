# MediSlot — Clinic / Lab Appointment System

MediSlot is a mobile-first clinic and lab appointment booking project built with HTML, CSS, JavaScript, Tailwind CSS, Python/Flask REST APIs, and MySQL.

## Requirements

- Python 3.10 or newer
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

Edit `.env` with a private random `SECRET_KEY` and the credentials for your local MySQL installation. Never commit `.env`.

Start the Flask app:

```powershell
python run.py
```

Open <http://127.0.0.1:5000/>. The `/api/v1/health` endpoint should return `{"status": "ok"}`.

## MySQL setup

Install and start MySQL Server locally. Set the MySQL credentials in `.env`, then run the schema and development sample data setup from the project root:

```powershell
python -m scripts.setup_db
```

The MySQL account in `.env` must be able to create the configured database and its tables. If using the local `root` account, enter its password as `MYSQL_PASSWORD`; never commit or share the `.env` file.

Use `python -m scripts.setup_db --schema-only` to create the database and tables without sample records. The seed creates local demo patient, doctor, and admin accounts with a randomly generated password printed once by the setup command. Store it securely; running the setup again rotates that password. Never use seeded accounts in production.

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
database/
  schema.sql
  seed.sql
scripts/
  setup_db.py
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
