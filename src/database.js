import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "./security.js";

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','manager','viewer')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  sku TEXT NOT NULL UNIQUE COLLATE NOCASE,
  category TEXT NOT NULL DEFAULT 'general',
  price REAL NOT NULL CHECK(price >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','archived')),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_items_category_status ON items(category,status);
CREATE INDEX IF NOT EXISTS idx_items_name ON items(name);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`;

export function createDatabase(path = ":memory:") {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  seed(db);
  return db;
}

function seed(db) {
  const count = db.prepare("SELECT COUNT(*) AS count FROM users").get().count;
  if (count > 0) return;
  const insertUser = db.prepare("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)");
  const admin = insertUser.run("admin", hashPassword("admin-demo"), "admin");
  insertUser.run("manager", hashPassword("manager-demo"), "manager");
  insertUser.run("viewer", hashPassword("viewer-demo"), "viewer");
  const insertItem = db.prepare(`INSERT INTO items(name,sku,category,price,stock,status,created_by) VALUES(?,?,?,?,?,?,?)`);
  const rows = [
    ["Industrial Router X2", "NET-1001", "network", 2490000, 18, "active"],
    ["Warehouse Scanner S8", "OPS-2001", "operations", 1790000, 32, "active"],
    ["Thermal Label Printer", "OPS-2002", "operations", 1290000, 7, "active"],
    ["Backup Power Unit 1kVA", "PWR-3001", "power", 3290000, 4, "paused"],
  ];
  for (const row of rows) insertItem.run(...row, Number(admin.lastInsertRowid));
}
