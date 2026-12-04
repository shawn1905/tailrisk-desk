import type { VercelRequest, VercelResponse } from "@vercel/node";

export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    ok: true,
    service: "tailrisk-desk",
    version: "1.0.0",
    network: "solana",
    coingeckoAnalystConfigured: Boolean(process.env.COINGECKO_API_KEY?.trim()),
    timestamp: new Date().toISOString(),
  });
}
