import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";

function setup() {
  return createApp({ databasePath: ":memory:", secret: "test-secret-with-enough-length", tokenTtlSeconds: 3600 });
}
async function call(app, method, url, { token, body = {}, ip = Math.random().toString() } = {}) {
  return app.handle({ method, url, body, ip, headers: token ? { authorization: `Bearer ${token}` } : {} });
}
async function login(app, username = "admin", password = "admin-demo") {
  const result = await call(app, "POST", "/api/auth/login", { body: { username, password } });
  assert.equal(result.status, 200);
  return result.body.token;
}

test("health and OpenAPI are public", async () => {
  const app = setup();
  assert.equal((await call(app, "GET", "/api/health")).body.status, "ok");
  assert.equal((await call(app, "GET", "/api/openapi.json")).body.openapi, "3.1.0");
  app.close();
});

test("login rejects wrong password and protected routes require token", async () => {
  const app = setup();
  assert.equal((await call(app, "POST", "/api/auth/login", { body: { username: "admin", password: "wrong" } })).status, 401);
  assert.equal((await call(app, "GET", "/api/items")).status, 401);
  app.close();
});

test("registration creates viewer and rejects duplicates", async () => {
  const app = setup();
  const body = { username: "new.user", password: "password-123" };
  const created = await call(app, "POST", "/api/auth/register", { body });
  assert.equal(created.status, 201);
  assert.equal(created.body.user.role, "viewer");
  assert.equal((await call(app, "POST", "/api/auth/register", { body })).status, 409);
  app.close();
});

test("RBAC: viewer reads, manager writes, admin deletes", async () => {
  const app = setup();
  const viewer = await login(app, "viewer", "viewer-demo");
  const manager = await login(app, "manager", "manager-demo");
  const admin = await login(app);
  const payload = { name: "Barcode Reader", sku: "OPS-9001", category: "operations", price: 890000, stock: 12 };
  assert.equal((await call(app, "POST", "/api/items", { token: viewer, body: payload })).status, 403);
  const created = await call(app, "POST", "/api/items", { token: manager, body: payload });
  assert.equal(created.status, 201);
  assert.equal((await call(app, "PATCH", `/api/items/${created.body.id}`, { token: manager, body: { stock: 9 } })).body.stock, 9);
  assert.equal((await call(app, "DELETE", `/api/items/${created.body.id}`, { token: manager })).status, 403);
  assert.equal((await call(app, "DELETE", `/api/items/${created.body.id}`, { token: admin })).status, 204);
  app.close();
});

test("search, filters, sorting and pagination", async () => {
  const app = setup();
  const token = await login(app, "viewer", "viewer-demo");
  const result = await call(app, "GET", "/api/items?category=operations&sort=price&direction=asc&pageSize=1", { token });
  assert.equal(result.body.total, 2);
  assert.equal(result.body.items.length, 1);
  assert.equal(result.body.items[0].sku, "OPS-2002");
  const search = await call(app, "GET", "/api/items?q=router", { token });
  assert.equal(search.body.items[0].sku, "NET-1001");
  app.close();
});

test("validation and duplicate SKU return useful errors", async () => {
  const app = setup();
  const token = await login(app, "manager", "manager-demo");
  assert.equal((await call(app, "POST", "/api/items", { token, body: { name: "", sku: "X", price: -1 } })).status, 400);
  assert.equal((await call(app, "POST", "/api/items", { token, body: { name: "Copy", sku: "NET-1001", price: 1 } })).status, 409);
  app.close();
});

test("dashboard, users and audit log are role protected", async () => {
  const app = setup();
  const viewer = await login(app, "viewer", "viewer-demo");
  const admin = await login(app);
  assert.ok((await call(app, "GET", "/api/dashboard", { token: viewer })).body.totals.items >= 4);
  assert.equal((await call(app, "GET", "/api/users", { token: viewer })).status, 403);
  assert.equal((await call(app, "GET", "/api/users", { token: admin })).body.users.length, 3);
  assert.ok((await call(app, "GET", "/api/audit-log", { token: admin })).body.entries.length >= 2);
  app.close();
});

test("dashboard UI is served", async () => {
  const app = setup();
  const result = await call(app, "GET", "/");
  assert.equal(result.status, 200);
  assert.match(result.body, /Operations Dashboard/);
  app.close();
});
