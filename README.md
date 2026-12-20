# Operations Dashboard — Full-stack API

[![Tests](https://github.com/Vietanh252531/sample-fullstack-api/actions/workflows/tests.yml/badge.svg)](https://github.com/Vietanh252531/sample-fullstack-api/actions/workflows/tests.yml)

A production-style full-stack portfolio project built with Node.js, SQLite and a responsive admin dashboard. It demonstrates the engineering concerns behind a real internal business system: authentication, role-based authorization, validation, inventory workflows, audit history, operational health checks and automated testing.

![Operations Dashboard](docs/dashboard.png)

## What is included

- Responsive operations dashboard served by the same application
- Registration and login with scrypt password hashing
- Signed, expiring bearer tokens
- Three roles: `viewer`, `manager`, `admin`
- Inventory CRUD with unique SKU enforcement
- Search, category/status filters, sorting and pagination
- Dashboard totals, stock and inventory value
- Admin user list and audit log
- SQLite persistence with indexes, constraints and seed data
- Request IDs, rate limiting, body-size limits and security headers
- OpenAPI document at `/api/openapi.json`
- Health endpoint at `/api/health`
- Docker image, Compose file and GitHub Actions test matrix
- No runtime dependencies; Node.js built-ins only

## Architecture

```text
Browser dashboard
      |
      v
Node.js HTTP server
  |- static UI
  |- auth + RBAC
  |- validation + rate limiting
  |- inventory/dashboard services
  `- audit logging
      |
      v
SQLite database
```

The codebase is separated into configuration, security, database, validation, application routing and server bootstrap modules so each concern can be tested and replaced independently. SQLite is intentional for a portable portfolio deployment; the data-access boundary can be moved to PostgreSQL for a multi-instance production system.

## Run locally

Requires Node.js 22.5 or newer.

```bash
npm start
```

Open http://localhost:3000.

Demo accounts:

| Role | Username | Password |
|---|---|---|
| Admin | `admin` | `admin-demo` |
| Manager | `manager` | `manager-demo` |
| Viewer | `viewer` | `viewer-demo` |

These are local demo credentials only. Change or remove seeded accounts before any real deployment.

## API overview

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/health` | Public | Service/database health |
| GET | `/api/openapi.json` | Public | OpenAPI 3.1 document |
| POST | `/api/auth/register` | Public | Register viewer |
| POST | `/api/auth/login` | Public | Login |
| GET | `/api/auth/me` | Authenticated | Current user |
| GET | `/api/dashboard` | Authenticated | Inventory summary |
| GET | `/api/items` | Authenticated | Search/filter/sort/paginate |
| POST | `/api/items` | Manager+ | Create item |
| PATCH | `/api/items/:id` | Manager+ | Update item |
| DELETE | `/api/items/:id` | Admin | Delete item |
| GET | `/api/users` | Admin | List users |
| GET | `/api/audit-log` | Admin | Recent audit entries |

Example:

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"username":"admin","password":"admin-demo"}'
```

## Configuration

Copy `.env.example` values into your environment. In production, `APP_SECRET` is required and must contain at least 32 characters.

## Docker

```bash
APP_SECRET='replace-with-at-least-32-random-characters' docker compose up --build
```

## Tests

```bash
npm test
```

The test suite covers public endpoints, authentication failures, registration, RBAC, CRUD, validation, duplicate SKU handling, search/filter/sort/pagination, dashboard data, admin-only routes, audit logging and dashboard serving.

## Security notes

Passwords are never stored in plain text. Tokens are HMAC-signed and expire. Authorization is enforced on the server for every protected operation, not only hidden in the UI. Inputs are validated, SQL uses bound parameters, request bodies are size-limited, and production refuses to start with a weak signing secret.

Copyright © 2026 Viet Anh. All rights reserved.
