import { createServer } from "node:http";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const app = createApp(config);
const maxBodyBytes = 1_000_000;

const server = createServer((req, res) => {
  const chunks = [];
  let size = 0;
  req.on("data", (chunk) => {
    size += chunk.length;
    if (size > maxBodyBytes) req.destroy();
    else chunks.push(chunk);
  });
  req.on("end", async () => {
    let body = {};
    const raw = Buffer.concat(chunks).toString("utf8");
    if (raw) {
      try { body = JSON.parse(raw); }
      catch {
        res.writeHead(400, { "content-type": "application/json" });
        return res.end(JSON.stringify({ error: "invalid json" }));
      }
    }
    const result = await app.handle({ method: req.method, url: req.url, headers: req.headers, body, ip: req.socket.remoteAddress });
    res.writeHead(result.status, {
      "content-type": result.contentType,
      "x-request-id": result.requestId,
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "access-control-allow-origin": config.corsOrigin,
    });
    res.end(result.body === null ? "" : typeof result.body === "string" ? result.body : JSON.stringify(result.body));
  });
});

server.listen(config.port, config.host, () => {
  console.log(JSON.stringify({ level: "info", message: "server listening", host: config.host, port: config.port }));
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => { app.close(); process.exit(0); }));
}
