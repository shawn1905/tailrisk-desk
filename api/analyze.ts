import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  fetchPoolOhlcvHours,
  fetchPoolTrades,
  fetchSolanaPool,
  fetchTokenPools,
} from "../src/coingecko.js";
import {
  auditExecutionSlippage,
  evaluatePoolRisk,
  simulateLpPosition,
} from "../src/quant.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const poolAddr = typeof req.query.pool === "string" ? req.query.pool.trim() : "";
    if (!poolAddr || poolAddr.length < 20) {
      return res.status(400).json({ error: "Missing or invalid Solana pool address (`pool`)" });
    }

    const positionUsd = Number(req.query.positionUsd ?? 10000);
    const rangeWidthPct = Number(req.query.rangeWidthPct ?? 20);
    const feeTierBpsRaw = req.query.feeTierBps ? Number(req.query.feeTierBps) : undefined;
    const hours = Math.max(24, Math.min(336, Number(req.query.hours ?? 168)));
    const wallet = typeof req.query.wallet === "string" ? req.query.wallet.trim() : "";

    const [pool, candles, trades] = await Promise.all([
      fetchSolanaPool(poolAddr),
      fetchPoolOhlcvHours(poolAddr, hours),
      fetchPoolTrades(poolAddr, 50).catch(() => []),
    ]);

    const simulation = simulateLpPosition(pool, candles, {
      positionUsd: Number.isFinite(positionUsd) ? positionUsd : 10000,
      rangeWidthPct: Number.isFinite(rangeWidthPct) ? rangeWidthPct : 20,
      feeTierBps: feeTierBpsRaw && Number.isFinite(feeTierBpsRaw) ? feeTierBpsRaw : undefined,
    });

    const executionAudit = auditExecutionSlippage(pool.address, trades, candles, wallet || undefined);
    const risk = evaluatePoolRisk(pool, simulation, executionAudit);

    // Fetch peer Solana pools for same base token to enable cross-DEX comparison
    let peers: Array<{
      address: string;
      name: string;
      dex: string;
      reserveUsd: number;
      volume24hUsd: number;
      feeTierBps: number;
      estFeeApr24hPct: number;
    }> = [];
    if (pool.baseAddress) {
      try {
        const tokenPools = await fetchTokenPools(pool.baseAddress);
        peers = tokenPools.slice(0, 6).map((p) => ({
          address: p.address,
          name: p.name,
          dex: p.dex,
          reserveUsd: Math.round(p.reserveUsd),
          volume24hUsd: Math.round(p.volume24hUsd),
          feeTierBps: p.feeTierBps,
          estFeeApr24hPct:
            p.reserveUsd > 0
              ? Number((((p.volume24hUsd * (p.feeTierBps / 10000)) / p.reserveUsd) * 365 * 100).toFixed(1))
              : 0,
        }));
      } catch {
        peers = [];
      }
    }

    res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
    return res.status(200).json({
      pool,
      simulation,
      executionAudit,
      risk,
      peers,
      candles: candles.slice(-72),
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Analysis failed";
    return res.status(502).json({ error: message });
  }
}
