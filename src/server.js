import { createServer } from "node:http";
import { createStore, handle } from "./app.js";

const store = createStore();
const port = process.env.PORT ?? 3000;

createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    let body = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      res.writeHead(400, { "content-type": "application/json" });
      return res.end(JSON.stringify({ error: "invalid json" }));
    }
    const result = handle(store, req.method, req.url, req.headers, body);
    res.writeHead(result.status, { "content-type": "application/json" });
    res.end(result.body === null ? "" : JSON.stringify(result.body));
  });
}).listen(port, () => console.log(`listening on http://localhost:${port}`));
