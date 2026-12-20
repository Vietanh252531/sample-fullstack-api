import { createHmac, timingSafeEqual } from "node:crypto";

// Demo secret only. Real deployments read this from an environment variable.
const SECRET = process.env.APP_SECRET ?? "demo-only-secret";

const users = new Map([
  ["admin", { password: "admin-demo", role: "admin" }],
  ["viewer", { password: "viewer-demo", role: "viewer" }],
]);

export function signToken(username, role) {
  const payload = Buffer.from(JSON.stringify({ sub: username, role })).toString("base64url");
  const sig = createHmac("sha256", SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = createHmac("sha256", SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString());
  } catch {
    return null;
  }
}

export function createStore() {
  const items = new Map();
  let nextId = 1;
  return {
    list: () => [...items.values()],
    create(data) {
      const item = { id: nextId++, ...data };
      items.set(item.id, item);
      return item;
    },
    remove: (id) => items.delete(id),
  };
}

export function handle(store, method, path, headers = {}, body = {}) {
  if (method === "POST" && path === "/login") {
    const user = users.get(body.username);
    if (!user || user.password !== body.password) {
      return { status: 401, body: { error: "invalid credentials" } };
    }
    return { status: 200, body: { token: signToken(body.username, user.role) } };
  }

  const auth = verifyToken((headers.authorization ?? "").replace("Bearer ", ""));
  if (!auth) return { status: 401, body: { error: "unauthorized" } };

  if (method === "GET" && path === "/items") {
    return { status: 200, body: store.list() };
  }
  if (method === "POST" && path === "/items") {
    if (auth.role !== "admin") return { status: 403, body: { error: "admin only" } };
    if (!body.name) return { status: 400, body: { error: "name is required" } };
    return { status: 201, body: store.create({ name: body.name }) };
  }
  const match = path.match(/^\/items\/(\d+)$/);
  if (method === "DELETE" && match) {
    if (auth.role !== "admin") return { status: 403, body: { error: "admin only" } };
    return store.remove(Number(match[1]))
      ? { status: 204, body: null }
      : { status: 404, body: { error: "not found" } };
  }
  return { status: 404, body: { error: "not found" } };
}
