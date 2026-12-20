import assert from "node:assert/strict";
import test from "node:test";
import { createStore, handle } from "../src/app.js";

function login(store, username, password) {
  const res = handle(store, "POST", "/login", {}, { username, password });
  assert.equal(res.status, 200);
  return { authorization: `Bearer ${res.body.token}` };
}

test("login rejects wrong password", () => {
  const store = createStore();
  assert.equal(handle(store, "POST", "/login", {}, { username: "admin", password: "x" }).status, 401);
});

test("admin can create and delete, viewer cannot", () => {
  const store = createStore();
  const admin = login(store, "admin", "admin-demo");
  const viewer = login(store, "viewer", "viewer-demo");
  assert.equal(handle(store, "POST", "/items", viewer, { name: "a" }).status, 403);
  const created = handle(store, "POST", "/items", admin, { name: "a" });
  assert.equal(created.status, 201);
  assert.equal(handle(store, "GET", "/items", viewer).body.length, 1);
  assert.equal(handle(store, "DELETE", `/items/${created.body.id}`, admin).status, 204);
});

test("requests without a valid token are rejected", () => {
  const store = createStore();
  assert.equal(handle(store, "GET", "/items", {}).status, 401);
  assert.equal(handle(store, "GET", "/items", { authorization: "Bearer forged.token" }).status, 401);
});
