#!/usr/bin/env node
// Serve exactly the public app bundle on one loopback origin. No uploads,
// directory listing, automatic browser launch or external dependencies.
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const app = "RepoLens",
  port = 8084;
const publish = new Set([
  "api.js",
  "app.js",
  "assets/cover.png",
  "assets/icon.svg",
  "assets/jetbrains-mono-latin-wght-normal.woff2",
  "assets/space-grotesk-latin-wght-normal.woff2",
  "base.css",
  "bindings.js",
  "graph.js",
  "import.js",
  "index.html",
  "map.js",
  "sample.js",
  "sources.js",
  "style.css",
  "ui.js",
  "vendor/fflate.js",
  "vendor/parsers.js",
  "worker.js",
]);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".gz": "application/gzip",
};
function parse(args) {
  if (!args.length) return port;
  if (
    args.length !== 2 ||
    args[0] !== "--port" ||
    !/^(?:0|[1-9][0-9]{0,4})$/.test(args[1]) ||
    Number(args[1]) > 65535
  )
    throw Error(
      "Use --port 1 through 65535 or --port 0 for a temporary address.",
    );
  return Number(args[1]);
}
async function serve(requested = port) {
  const srv = http.createServer(async (req, res) => {
    function send(status, type, data) {
      res.writeHead(status, {
        "Content-Type": type,
        "Content-Length": Buffer.byteLength(data),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Security-Policy": "frame-ancestors 'none'",
      });
      res.end(req.method === "HEAD" ? undefined : data);
    }
    if (
      req.headers.host !== "127.0.0.1:" + srv.address()?.port ||
      !["GET", "HEAD"].includes(req.method)
    )
      return send(403, "text/plain", "Local viewer only");
    const asset = req.url.split("?", 1)[0];
    const name = asset === "/" ? "index.html" : asset.slice(1);
    if (!asset.startsWith("/") || !publish.has(name))
      return send(404, "text/plain", "Unknown asset");
    try {
      const data = await fs.readFile(path.resolve(__dirname, "..", name));
      send(200, mime[path.extname(name)], data);
    } catch {
      send(
        500,
        "text/plain",
        "Missing app file. Extract the complete package.",
      );
    }
  });
  await new Promise((resolve, reject) => {
    srv.once("error", reject);
    srv.listen(requested, "127.0.0.1", resolve);
  });
  return srv;
}
async function main(args) {
  if (args.length === 1 && args[0] === "--help") {
    console.log(
      `${app}  ·  node tools/serve.cjs [--port ${port}]\nBind to 127.0.0.1 only. Press Ctrl+C to stop.`,
    );
    return;
  }
  const srv = await serve(parse(args));
  console.log(
    `${app}  ·  http://127.0.0.1:${srv.address().port}/\nPress Ctrl+C to stop.  按 Ctrl+C 停止。`,
  );
}
module.exports = { serve, parse, publish };
if (require.main === module)
  main(process.argv.slice(2)).catch((err) => {
    console.error(
      err.code === "EADDRINUSE"
        ? "Port in use. Close the existing server or choose --port NUMBER."
        : err.message,
    );
    process.exitCode = 1;
  });
