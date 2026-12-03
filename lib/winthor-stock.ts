import "server-only";

export type StockBranch = "1" | "3" | "4";
export type StockFilter = "all" | "zero" | "positive" | "blocked";
export type StockView = "available" | "blocked" | "both";
export type BranchStock = { available: number; blocked: number };

export async function getWinthorStockSnapshot(branch: StockBranch) {
  const endpoint = String(process.env.WINTHOR_STOCK_API_URL || "").trim();
  const token = String(process.env.WINTHOR_STOCK_API_TOKEN || "").trim();
  if (!endpoint || !token) throw new Error("API de estoque WinThor não configurada.");
  const url = new URL(endpoint);
  url.pathname = `${url.pathname.replace(/\/$/, "")}/snapshot`;
  url.searchParams.set("branch", branch);
  const response = await fetch(url.toString(), {
    headers: { authorization: `Bearer ${token}` },
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error("Não foi possível consultar o estoque WinThor.");
  const payload = await response.json();
  if (payload?.branch !== branch || !Array.isArray(payload?.rows) || payload.rows.length < 1000)
    throw new Error("Resposta de estoque WinThor incompleta.");
  const bySku = new Map<string, BranchStock>();
  for (const row of payload.rows) {
    if (!Array.isArray(row) || row.length !== 3) continue;
    const sku = String(row[0] || "").trim();
    const available = Number(row[1]);
    const blocked = Number(row[2]);
    if (sku && Number.isFinite(available) && Number.isFinite(blocked))
      bySku.set(sku, { available, blocked });
  }
  return { bySku, retrievedAt: String(payload.retrievedAt || "") };
}
