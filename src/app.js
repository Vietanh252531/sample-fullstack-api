import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabase } from "./database.js";
import { hashPassword, signToken, verifyPassword, verifyToken, RateLimiter } from "./security.js";
import { HttpError, parseListQuery, validateCredentials, validateItem, validateRegistration } from "./validation.js";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const staticFiles = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
};
const roleRank = { viewer: 1, manager: 2, admin: 3 };

export function createApp(config) {
  const db = createDatabase(config.databasePath);
  const limiter = new RateLimiter();
  const startedAt = Date.now();

  function audit(userId, action, entity, entityId, details = {}) {
    db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,details) VALUES(?,?,?,?,?)")
      .run(userId ?? null, action, entity, entityId ?? null, JSON.stringify(details));
  }
  function authenticate(headers) {
    const token = String(headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    const claims = verifyToken(token, config.secret);
    if (!claims) throw new HttpError(401, "unauthorized");
    const user = db.prepare("SELECT id,username,role,created_at FROM users WHERE id=?").get(claims.sub);
    if (!user) throw new HttpError(401, "unauthorized");
    return user;
  }
  function requireRole(user, role) {
    if (roleRank[user.role] < roleRank[role]) throw new HttpError(403, `${role} role required`);
  }
  function itemById(id) {
    const item = db.prepare("SELECT * FROM items WHERE id=?").get(id);
    if (!item) throw new HttpError(404, "item not found");
    return item;
  }

  async function handle({ method, url, headers = {}, body = {}, ip = "local" }) {
    const parsed = new URL(url, "http://localhost");
    const path = parsed.pathname;
    const requestId = headers["x-request-id"] || crypto.randomUUID();
    try {
      const rate = limiter.check(ip);
      if (!rate.allowed) throw new HttpError(429, "too many requests");
      if (method === "GET" && staticFiles[path]) {
        const [file, type] = staticFiles[path];
        return { status: 200, body: readFileSync(join(publicDir, file), "utf8"), contentType: type, requestId };
      }
      if (method === "GET" && path === "/api/health") {
        db.prepare("SELECT 1").get();
        return json(200, { status: "ok", database: "ok", uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000) }, requestId);
      }
      if (method === "GET" && path === "/api/openapi.json") return json(200, openApi(), requestId);
      if (method === "POST" && path === "/api/auth/register") {
        const input = validateRegistration(body);
        try {
          const result = db.prepare("INSERT INTO users(username,password_hash,role) VALUES(?,?,'viewer')")
            .run(input.username, hashPassword(input.password));
          const user = { id: Number(result.lastInsertRowid), username: input.username, role: "viewer" };
          audit(user.id, "register", "user", user.id);
          return json(201, { user, token: signToken(user, config.secret, config.tokenTtlSeconds) }, requestId);
        } catch (error) {
          if (String(error.message).includes("UNIQUE")) throw new HttpError(409, "username already exists");
          throw error;
        }
      }
      if (method === "POST" && path === "/api/auth/login") {
        const input = validateCredentials(body);
        const row = db.prepare("SELECT * FROM users WHERE username=? COLLATE NOCASE").get(input.username);
        if (!row || !verifyPassword(input.password, row.password_hash)) throw new HttpError(401, "invalid credentials");
        const user = { id: row.id, username: row.username, role: row.role };
        audit(user.id, "login", "user", user.id);
        return json(200, { user, token: signToken(user, config.secret, config.tokenTtlSeconds), expiresIn: config.tokenTtlSeconds }, requestId);
      }

      const user = authenticate(headers);
      if (method === "GET" && path === "/api/auth/me") return json(200, { user }, requestId);
      if (method === "GET" && path === "/api/dashboard") {
        const totals = db.prepare(`SELECT COUNT(*) items, COALESCE(SUM(stock),0) stock, COALESCE(SUM(price*stock),0) inventoryValue, SUM(status='active') active FROM items`).get();
        const categories = db.prepare("SELECT category,COUNT(*) count FROM items GROUP BY category ORDER BY count DESC").all();
        return json(200, { totals, categories }, requestId);
      }
      if (method === "GET" && path === "/api/items") {
        const query = parseListQuery(parsed.searchParams);
        const where = [];
        const values = [];
        if (query.q) { where.push("(name LIKE ? OR sku LIKE ?)"); values.push(`%${query.q}%`, `%${query.q}%`); }
        if (query.category) { where.push("category=?"); values.push(query.category); }
        if (query.status) { where.push("status=?"); values.push(query.status); }
        const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
        const total = db.prepare(`SELECT COUNT(*) count FROM items ${clause}`).get(...values).count;
        const items = db.prepare(`SELECT * FROM items ${clause} ORDER BY ${query.sort} ${query.direction} LIMIT ? OFFSET ?`)
          .all(...values, query.pageSize, (query.page - 1) * query.pageSize);
        return json(200, { items, page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) }, requestId);
      }
      if (method === "POST" && path === "/api/items") {
        requireRole(user, "manager");
        const item = validateItem(body);
        try {
          const result = db.prepare(`INSERT INTO items(name,sku,category,price,stock,status,created_by) VALUES(?,?,?,?,?,?,?)`)
            .run(item.name, item.sku, item.category, item.price, item.stock, item.status ?? "active", user.id);
          const created = itemById(Number(result.lastInsertRowid));
          audit(user.id, "create", "item", created.id, { sku: created.sku });
          return json(201, created, requestId);
        } catch (error) {
          if (String(error.message).includes("UNIQUE")) throw new HttpError(409, "sku already exists");
          throw error;
        }
      }
      const itemMatch = path.match(/^\/api\/items\/(\d+)$/);
      if (itemMatch && method === "GET") return json(200, itemById(Number(itemMatch[1])), requestId);
      if (itemMatch && method === "PATCH") {
        requireRole(user, "manager");
        const id = Number(itemMatch[1]);
        itemById(id);
        const item = validateItem(body, { partial: true });
        const assignments = Object.keys(item).map((field) => `${field}=?`).join(",");
        try {
          db.prepare(`UPDATE items SET ${assignments},updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...Object.values(item), id);
        } catch (error) {
          if (String(error.message).includes("UNIQUE")) throw new HttpError(409, "sku already exists");
          throw error;
        }
        audit(user.id, "update", "item", id, item);
        return json(200, itemById(id), requestId);
      }
      if (itemMatch && method === "DELETE") {
        requireRole(user, "admin");
        const id = Number(itemMatch[1]);
        itemById(id);
        db.prepare("DELETE FROM items WHERE id=?").run(id);
        audit(user.id, "delete", "item", id);
        return { status: 204, body: null, contentType: "application/json", requestId };
      }
      if (method === "GET" && path === "/api/users") {
        requireRole(user, "admin");
        return json(200, { users: db.prepare("SELECT id,username,role,created_at FROM users ORDER BY id").all() }, requestId);
      }
      if (method === "GET" && path === "/api/audit-log") {
        requireRole(user, "admin");
        return json(200, { entries: db.prepare(`SELECT a.*,u.username FROM audit_log a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 100`).all() }, requestId);
      }
      throw new HttpError(404, "route not found");
    } catch (error) {
      if (error instanceof HttpError) return json(error.status, { error: error.message, details: error.details, requestId }, requestId);
      console.error(JSON.stringify({ level: "error", requestId, message: error.message }));
      return json(500, { error: "internal server error", requestId }, requestId);
    }
  }
  return { handle, db, close: () => db.close() };
}

function json(status, body, requestId) {
  return { status, body, contentType: "application/json; charset=utf-8", requestId };
}

function openApi() {
  return {
    openapi: "3.1.0",
    info: { title: "Operations Dashboard API", version: "2.0.0" },
    paths: {
      "/api/health": { get: { summary: "Health check" } },
      "/api/auth/register": { post: { summary: "Register viewer account" } },
      "/api/auth/login": { post: { summary: "Login" } },
      "/api/dashboard": { get: { summary: "Inventory summary", security: [{ bearerAuth: [] }] } },
      "/api/items": { get: { summary: "Search and paginate items" }, post: { summary: "Create item (manager+)" } },
      "/api/items/{id}": { get: { summary: "Get item" }, patch: { summary: "Update item (manager+)" }, delete: { summary: "Delete item (admin)" } },
      "/api/users": { get: { summary: "List users (admin)" } },
      "/api/audit-log": { get: { summary: "Audit log (admin)" } },
    },
    components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } },
  };
}
