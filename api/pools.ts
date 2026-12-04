import type { VercelRequest, VercelResponse } from "@vercel/node";
import { searchSolanaPools } from "../src/coingecko.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const pools = await searchSolanaPools(q);
    res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
    return res.status(200).json({
      query: q,
      count: pools.length,
      pools: pools.slice(0, 15),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch Solana pools";
    return res.status(502).json({ error: message });
  }
}
