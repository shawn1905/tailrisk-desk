import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { URL } from "node:url";
import healthHandler from "../api/health.js";
import poolsHandler from "../api/pools.js";
import analyzeHandler from "../api/analyze.js";
import marketsIntelHandler from "../api/markets-intel.js";

const PORT = Number(process.env.PORT ?? 3000);
const PUBLIC_DIR = path.resolve(process.cwd(), "public");

function makeRes(res: http.ServerResponse) {
  return {
    setHeader: (k: string, v: string) => res.setHeader(k, v),
    status(code: number) {
      res.statusCode = code;
      return this;
    },
    json(data: unknown) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(data));
      return this;
    },
  };
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const query = Object.fromEntries(u.searchParams.entries());
  const vReq = { query, method: req.method, url: req.url } as never;
  const vRes = makeRes(res) as never;

  if (u.pathname === "/api/health") return healthHandler(vReq, vRes);
  if (u.pathname === "/api/pools") return poolsHandler(vReq, vRes);
  if (u.pathname === "/api/analyze") return analyzeHandler(vReq, vRes);
  if (u.pathname === "/api/markets-intel") return marketsIntelHandler(vReq, vRes);

  const filePath = path.join(PUBLIC_DIR, u.pathname === "/" ? "index.html" : u.pathname);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath);
    const mime =
      ext === ".html" ? "text/html" : ext === ".css" ? "text/css" : ext === ".js" ? "application/javascript" : "application/octet-stream";
    res.setHeader("Content-Type", `${mime}; charset=utf-8`);
    fs.createReadStream(filePath).pipe(res);
    return;
  }
  res.statusCode = 404;
  res.end("Not found");
});

server.listen(PORT, () => {
  console.log(`TailRisk Desk local server running at http://localhost:${PORT}`);
});
