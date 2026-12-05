import type { VercelRequest, VercelResponse } from "@vercel/node";
import { fetchPerpDerivatives, searchSolanaPools } from "../src/coingecko.js";
import { analyzePerpBasis, analyzeRwaAsset, type RwaAssetRow } from "../src/quant.js";

const RWA_WATCHLIST: Array<{ ticker: string; category: RwaAssetRow["category"] }> = [
  { ticker: "NVDAx", category: "Tokenized Stock" },
  { ticker: "TSLAx", category: "Tokenized Stock" },
  { ticker: "AAPLx", category: "Tokenized Stock" },
  { ticker: "SPYx", category: "Tokenized ETF" },
  { ticker: "USDY", category: "Yield RWA" },
  { ticker: "XAUT", category: "Tokenized Gold" },
];

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const asset = typeof req.query.asset === "string" && req.query.asset.trim() ? req.query.asset.trim().toUpperCase() : "SOL";

    const [perpTickers, rwaResults] = await Promise.all([
      fetchPerpDerivatives(asset).catch(() => []),
      Promise.all(
        RWA_WATCHLIST.map(async (item) => {
          try {
            const pools = await searchSolanaPools(item.ticker);
            return analyzeRwaAsset(item.ticker, item.category, pools);
          } catch {
            return null;
          }
        }),
      ),
    ]);

    const fundingBasis = analyzePerpBasis(asset, perpTickers);
    const rwaAssets = rwaResults.filter((r): r is RwaAssetRow => r !== null);

    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
    return res.status(200).json({
      asset,
      fundingBasis,
      rwaAssets,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load market intel";
    return res.status(502).json({ error: message });
  }
}
