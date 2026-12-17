// 本地预览静态服务器：带 Cache-Control: no-store，保证每次打开都是最新构建。
// 用法：node server.mjs [port] [distDir]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const port = Number(process.argv[2] || 4181);
const dist = normalize(process.argv[3] || "dist");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
};

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path.endsWith("/")) path += "index.html";
    const file = normalize(join(dist, path));
    if (!file.startsWith(normalize(dist))) throw new Error("forbidden");
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": MIME[extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store, must-revalidate",
    });
    res.end(body);
  } catch {
    // SPA：非资源路径回退 index.html（hash 路由本身不需要，但刷新兜底）
    readFile(join(dist, "index.html"))
      .then((body) => {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store, must-revalidate" });
        res.end(body);
      })
      .catch(() => {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end("Not Found");
      });
  }
}).listen(port, () => console.log(`[yanzhu] http://127.0.0.1:${port}  (no-cache)`));
