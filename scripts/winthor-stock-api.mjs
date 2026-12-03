import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import oracledb from "oracledb";

const password = process.env.ORACLE_PASSWORD;
const token = process.env.WINTHOR_STOCK_API_TOKEN;
if (!password || !token) throw new Error("Configure ORACLE_PASSWORD e WINTHOR_STOCK_API_TOKEN.");
oracledb.initOracleClient({
  libDir: process.env.ORACLE_CLIENT_DIR ||
    "C:\\Users\\administrativo18\\Downloads\\instantclient-basic-windows.x64-23.26.4.0.0\\instantclient_23_26",
});

const cache = new Map();
const cacheMs = 5 * 60_000;
function authorized(received) {
  if (!received || typeof received !== "string") return false;
  return timingSafeEqual(
    createHash("sha256").update(token).digest(),
    createHash("sha256").update(received.replace(/^Bearer\s+/i, "")).digest(),
  );
}

async function readBranch(branch) {
  const connection = await oracledb.getConnection({
    user: process.env.ORACLE_USER || "loja",
    password,
    connectString: process.env.ORACLE_CONNECT_STRING || "10.130.1.2:1521/WINTL",
  });
  let resultSet;
  try {
    const result = await connection.execute(
      `SELECT codprod,
              NVL(qtestger, 0) - NVL(qtbloqueada, 0) - NVL(qtindeniz, 0) - NVL(qtreserv, 0),
              NVL(qtbloqueada, 0)
         FROM pcest WHERE codfilial = :branch AND codprod IS NOT NULL`,
      { branch },
      { resultSet: true, fetchArraySize: 1000 },
    );
    resultSet = result.resultSet;
    const rows = [];
    while (true) {
      const chunk = await resultSet.getRows(1000);
      if (!chunk.length) break;
      for (const [sku, available, blocked] of chunk)
        rows.push([String(sku).trim(), Number(available), Number(blocked)]);
    }
    if (rows.length < 1000) throw new Error("Consulta Oracle incompleta.");
    return { branch, retrievedAt: new Date().toISOString(), rows };
  } finally {
    if (resultSet) await resultSet.close();
    await connection.close();
  }
}

async function snapshot(branch) {
  const cached = cache.get(branch);
  if (cached && Date.now() - cached.createdAt < cacheMs) return cached.promise;
  const promise = readBranch(branch);
  cache.set(branch, { createdAt: Date.now(), promise });
  try { return await promise; }
  catch (error) { cache.delete(branch); throw error; }
}

createServer(async (req, res) => {
  if (!authorized(req.headers.authorization)) {
    res.writeHead(401).end(JSON.stringify({ error: "Não autorizado." }));
    return;
  }
  const url = new URL(req.url || "/", "http://localhost");
  const branch = url.searchParams.get("branch");
  if (req.method !== "GET" || url.pathname !== "/snapshot" || !["1", "3", "4"].includes(branch)) {
    res.writeHead(404).end(JSON.stringify({ error: "Consulta inválida." }));
    return;
  }
  try {
    const data = await snapshot(branch);
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "private, max-age=60" });
    res.end(JSON.stringify(data));
  } catch (error) {
    console.error("Falha na consulta de estoque:", error);
    res.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({ error: "WinThor indisponível." }));
  }
}).listen(Number(process.env.WINTHOR_STOCK_API_PORT || 3877),
  process.env.WINTHOR_STOCK_API_HOST || "127.0.0.1",
  () => console.log("API de estoque WinThor iniciada."));
