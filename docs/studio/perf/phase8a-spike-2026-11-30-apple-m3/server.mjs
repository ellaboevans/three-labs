import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const R = path.dirname(new URL(import.meta.url).pathname);
const map = { "/ort/": "node_modules/onnxruntime-web/dist/", "/three/": "node_modules/three/", "/models/": "models/", "/web/": "web/" };
const types = { ".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".wasm": "application/wasm", ".onnx": "application/octet-stream", ".json": "application/json" };
http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split("?")[0]);
  for (const [p, d] of Object.entries(map)) if (u.startsWith(p)) {
    const f = path.join(R, d, u.slice(p.length)); if (!f.startsWith(R)) break;
    if (fs.existsSync(f) && fs.statSync(f).isFile()) { s.writeHead(200, { "content-type": types[path.extname(f)] ?? "application/octet-stream", "cache-control": "no-store" }); return fs.createReadStream(f).pipe(s); }
  }
  s.writeHead(404); s.end("no");
}).listen(3299, "127.0.0.1", () => console.log("up"));
