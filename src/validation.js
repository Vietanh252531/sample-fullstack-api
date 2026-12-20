export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const clean = (value) => typeof value === "string" ? value.trim() : "";

export function validateCredentials(body) {
  const username = clean(body?.username);
  const password = typeof body?.password === "string" ? body.password : "";
  if (!username || !password) throw new HttpError(400, "username and password are required");
  return { username, password };
}

export function validateRegistration(body) {
  const { username, password } = validateCredentials(body);
  if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) throw new HttpError(400, "username must be 3-40 letters, numbers, dot, dash or underscore");
  if (password.length < 8) throw new HttpError(400, "password must contain at least 8 characters");
  return { username, password };
}

export function validateItem(body, { partial = false } = {}) {
  const errors = [];
  const item = {};
  const text = (field, max) => {
    if (body?.[field] === undefined) { if (!partial) errors.push(`${field} is required`); return; }
    const value = clean(body[field]);
    if (!value || value.length > max) errors.push(`${field} must contain 1-${max} characters`);
    else item[field] = value;
  };
  text("name", 120);
  text("sku", 64);
  if (body?.category !== undefined || !partial) {
    const category = clean(body?.category || "general");
    if (!category || category.length > 60) errors.push("category must contain 1-60 characters");
    else item.category = category;
  }
  if (body?.price !== undefined || !partial) {
    const price = Number(body?.price);
    if (!Number.isFinite(price) || price < 0) errors.push("price must be a non-negative number");
    else item.price = price;
  }
  if (body?.stock !== undefined || !partial) {
    const stock = Number(body?.stock ?? 0);
    if (!Number.isInteger(stock) || stock < 0) errors.push("stock must be a non-negative integer");
    else item.stock = stock;
  }
  if (body?.status !== undefined) {
    if (!["active", "paused", "archived"].includes(body.status)) errors.push("status is invalid");
    else item.status = body.status;
  }
  if (errors.length) throw new HttpError(400, "validation failed", errors);
  if (partial && Object.keys(item).length === 0) throw new HttpError(400, "no updatable fields supplied");
  return item;
}

export function parseListQuery(params) {
  const page = Math.max(1, Number(params.get("page") ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(params.get("pageSize") ?? 20) || 20));
  const sort = ["name", "price", "stock", "created_at", "updated_at"].includes(params.get("sort")) ? params.get("sort") : "created_at";
  const direction = params.get("direction") === "asc" ? "ASC" : "DESC";
  return {
    page, pageSize, sort, direction,
    q: clean(params.get("q") ?? ""),
    category: clean(params.get("category") ?? ""),
    status: ["active", "paused", "archived"].includes(params.get("status")) ? params.get("status") : "",
  };
}
