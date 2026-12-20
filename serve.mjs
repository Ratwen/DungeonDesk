import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
const mime = {
  ".otf": "font/otf",
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};
const port = Number(process.env.PORT || 4173);
export const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  try {
    if (!/^\/(assets\/)?[\w.-]*$/.test(path)) throw Error();
    const file = path === "/" ? "/index.html" : path;
    const data = await readFile(new URL("./dist" + file, import.meta.url));
    res.writeHead(200, {
      "Content-Type": mime[extname(file)] || "application/octet-stream",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
