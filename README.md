# Sample Full-stack API

A small REST API demonstrating authentication, role-based authorization
and CRUD. Plain Node.js, no external dependencies.

## Run

```bash
npm start        # http://localhost:3000
npm test         # automated tests
```

## Endpoints

| Method | Path         | Role   | Description          |
|--------|--------------|--------|----------------------|
| POST   | /login       | public | Get a signed token   |
| GET    | /items       | any    | List items           |
| POST   | /items       | admin  | Create an item       |
| DELETE | /items/:id   | admin  | Delete an item       |

Demo accounts: `admin` / `admin-demo`, `viewer` / `viewer-demo`.
In production the signing secret comes from the `APP_SECRET`
environment variable and passwords are stored hashed.
