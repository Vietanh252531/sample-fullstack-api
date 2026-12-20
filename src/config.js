export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === "production";
  const secret = env.APP_SECRET ?? (production ? "" : "development-only-secret-change-me");
  if (production && secret.length < 32) {
    throw new Error("APP_SECRET must contain at least 32 characters in production");
  }
  return {
    production,
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? "0.0.0.0",
    databasePath: env.DATABASE_PATH ?? "data/app.sqlite3",
    secret,
    tokenTtlSeconds: Number(env.TOKEN_TTL_SECONDS ?? 3600),
    corsOrigin: env.CORS_ORIGIN ?? "http://localhost:3000",
  };
}
