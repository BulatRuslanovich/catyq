import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, sep } from "node:path";

const types = {
  ".css": "text/css",
  ".html": "text/html",
  ".ico": "image/x-icon",
  ".js": "text/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

// Keep one consistent export for all workers, including when a build is started
// in another terminal. Never turn request paths into filesystem paths.
const root = new URL("../../frontend/out/", import.meta.url);
const files = new Map();
for (const name of readdirSync(root, { recursive: true })) {
  const type = types[extname(name)];
  if (!type) continue;
  const path = name.split(sep).join("/");
  files.set("/" + path, { type, body: readFileSync(new URL(path, root)) });
}
if (!files.has("/index.html")) throw Error("Run make web-check first");

createServer((request, response) => {
  const path = request.url.split("?")[0];
  const file = files.get(path === "/" ? "/index.html" : path);
  if (!file || !["GET", "HEAD"].includes(request.method)) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    "Content-Type": file.type,
    "Content-Length": file.body.length,
    "Cache-Control": "no-store",
  });
  response.end(file.body);
}).listen(Number(process.argv[2]), "127.0.0.1");
