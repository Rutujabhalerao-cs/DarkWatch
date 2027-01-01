# DarkWatch

DarkWatch is an educational MVP for local, synthetic threat-intelligence monitoring. It provides a dashboard for managing authorized keywords, running fixture-based scans, reviewing synthetic findings, and exporting reports.

> **Synthetic data only:** DarkWatch scans five fictional HTML and text fixtures bundled with the project. It does not connect to Tor, `.onion` sites, the dark web, external websites, or live threat-intelligence sources.

## Features

- Account registration and sign-in with password hashing and authenticated API access.
- Overview dashboard with scan, keyword, and finding counts; severity distribution; and recent activity.
- Keyword manager to add, edit, enable, pause, filter, and delete monitored terms.
- Findings view with keyword search, severity filters, date sorting, and record details.
- Simulated scan workflow with queued, running, completed, and failed statuses.
- In-app mock alert history and configurable simulated email-alert preferences. No email is sent.
- Report history, detail previews, and authenticated JSON or CSV downloads.
- Responsive React dashboard, protected API routes, and Docker Compose network separation.

## Architecture

```text
Browser
  | HTTP on localhost:8080
  v
Nginx frontend -- /api proxy --> Node.js / Express API
                                      |             |
                                      v             v
                              SQLite data file   Redis queues
                                                    ^
                                                    |
                                      Isolated Python scanner
                                      (local fixtures only)
```

The backend creates scan tasks in the Redis `scan_tasks` queue. The Python worker reads those tasks, checks the local fixtures, and sends results to `scan_findings`. The backend consumes results and stores user-scoped records in SQLite. The scanner receives a Redis connection only; it has no database credentials or database network access.

In Docker Compose, the frontend is published on host port `8080`. Nginx proxies `/api/` to the backend on the private Compose network; backend port `4000` and Redis are not published as host ports, and SQLite data remains in a named volume. The scanner shares a private network with Redis. Backend and scanner containers run as non-root users.

## Technology stack

- **Frontend:** React 18, Vite, Chart.js, DOMPurify, and Vitest with Testing Library.
- **Backend:** Node.js, Express, JWT authentication, bcrypt password hashing, Zod validation, SQLite (`better-sqlite3`), and Redis.
- **Scanner:** Python 3.12, Redis, Beautiful Soup, and Bleach.
- **Deployment:** Docker Compose and Nginx.

## Project structure

```text
.
├── backend/
│   ├── .env.example
│   ├── controllers/
│   ├── database/
│   ├── middleware/
│   ├── routes/
│   ├── services/
│   └── tests/
├── docker/
│   ├── database.Dockerfile
│   ├── frontend.Dockerfile
│   ├── nginx.conf
│   └── scanner.Dockerfile
├── frontend/
│   └── src/
│       ├── components/
│       ├── pages/
│       └── services/
├── scanner/
│   ├── engine/
│   ├── fixtures/
│   ├── tests/
│   └── workers/
├── shared/
│   └── schemas/
├── Dockerfile
├── LICENSE
├── TERMS.md
├── docker-compose.yml
├── .env.example
└── README.md
```

## Dashboard pages

- **Sign in / Register:** Create an account or sign in.
- **Overview:** View workspace totals, severity charts, and recent activity.
- **Keyword manager:** Maintain the terms used by local fixture scans.
- **Findings:** Search and filter loaded findings, sort by detection time, and view details.
- **Mock alerts:** Review in-app notification records created by the simulation.
- **Scanner:** Start a synthetic scan and view its status, source count, and match count.
- **Reports:** Generate and review report snapshots and download them as JSON or CSV.
- **Settings:** View the account email, change simulated alert preferences, and sign out.

## Setup with Docker Compose

Requirements: Docker Desktop with the Docker Compose plugin.

1. Create a private local `.env` from `.env.example` if you do not already have one.
2. Set `JWT_SECRET` to a private value of at least 32 characters and set `REDIS_PASSWORD`. The Compose configuration requires both; `REDIS_PASSWORD` is not listed in the checked-in root `.env.example`.
3. From the project root, build and start the services:

   ```powershell
   docker compose up --build -d
   ```

4. Check service status and open [http://localhost:8080](http://localhost:8080).
5. Register an account. Passwords must be at least 12 characters and no more than 72 UTF-8 bytes.

The Docker frontend uses the same-origin `/api` path and Nginx proxy. No backend, Redis, or database host port needs to be opened.

Stop the services with:

```powershell
docker compose down
```

This leaves named data volumes in place. `docker compose down -v` removes those volumes, including local SQLite records and Redis state.

## Local development

Use Node.js 22 for local parity with the production Docker images; the backend package declares Node.js 18 or later. Use Python 3.12 to match the scanner image. A Redis service must be available to run the backend and worker; keep its URL and credentials in your local environment, not in source control.

### Backend

The backend reads `JWT_SECRET` and `REDIS_URL` from its environment (or a local `backend/.env`). `JWT_SECRET` must be at least 32 characters. `PORT` defaults to `4000`; the default SQLite file is `backend/database/darkwatch.sqlite3`. `FRONTEND_ORIGIN` defaults to `http://localhost:5173`.

```powershell
Set-Location backend
npm ci
npm start
```

For development with Node's watch mode, run `npm run dev` instead of `npm start`.

### Scanner worker

Configure `REDIS_URL` in the worker's environment to use the same Redis service as the backend, then run:

```powershell
Set-Location scanner
python -m pip install -r requirements.txt
python -m workers.redis_worker
```

The worker consumes `scan_tasks` and publishes results to `scan_findings`. It reads only the bundled `scanner/fixtures/*.html` and `scanner/fixtures/*.txt` files; task messages cannot supply filesystem paths.

### Frontend

In a separate terminal, start the Vite development server:

```powershell
Set-Location frontend
npm ci
npm run dev
```

The frontend API client defaults to `http://localhost:4000/api`. Set `VITE_API_URL` only when the API uses a different base URL. For cross-origin local development, configure the backend's `FRONTEND_ORIGIN` to match the frontend origin.

## Testing and production build

Run each suite from its package directory:

```powershell
# Frontend
Set-Location frontend
npm ci
npm test
npm run build

# Backend
Set-Location ..\backend
npm ci
npm test

# Scanner
Set-Location ..\scanner
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
```

The frontend test command runs Vitest in jsdom. The backend test command uses Node's built-in test runner. The scanner tests use synthetic fixtures and mocked/in-memory Redis behavior; they do not require external sources.

## Backend API

The API base path is `/api`. Registration and login are public; all other listed API routes require an authenticated session and operate on the signed-in user's data. `/health` is a separate health check.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Backend health check |
| `POST` | `/api/auth/register` | Register an account |
| `POST` | `/api/auth/login` | Sign in |
| `GET` | `/api/dashboard/stats` | Dashboard counts, severity totals, and recent activity |
| `GET`, `POST` | `/api/keywords` | List or add keywords |
| `PATCH`, `DELETE` | `/api/keywords/:id` | Edit/enable/pause or delete a keyword |
| `POST` | `/api/scan/simulate` | Queue a scan of local fixtures |
| `GET` | `/api/scan/status/:id` | Get status for an owned scan |
| `GET` | `/api/findings` | List the signed-in user's findings |
| `GET` | `/api/findings/:id` | Get details for an owned finding |
| `GET` | `/api/reports` | List generated reports |
| `POST` | `/api/reports/generate` | Generate a findings report (`json` or `csv`) |
| `GET` | `/api/reports/:id/download` | Download an owned report |
| `GET` | `/api/notifications` | List in-app simulated notices |
| `GET`, `PATCH` | `/api/settings/notifications` | Read or update simulated alert preferences |

Findings search, severity filtering, and sorting are performed in the frontend over the loaded records. Report downloads are authenticated; PDF and TXT formats are not implemented.

## Safety and known limitations

- This is an educational MVP, not a production threat-intelligence service.
- The scanner processes five bundled synthetic fixtures only. It does not perform network discovery, crawling, or external collection.
- Severity is assigned using a small set of text-matching rules; it is not a validated risk assessment.
- Alerts are local simulation records only. No email provider is contacted and no message is sent.
- Reports are snapshots of the signed-in user's findings and are available only as JSON or CSV.
- Data storage is local SQLite with Redis-backed scan queues. Operational features such as production-grade deployment, centralized monitoring, and backup/recovery procedures are outside this MVP's scope.
- Authentication tokens are held in frontend memory and are lost when the page is refreshed.

Use only authorized keywords and the included synthetic data. Do not treat simulated results as evidence of real-world exposure.
