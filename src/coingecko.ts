import {
  inferFeeTierBps,
  type OhlcvCandle,
  type PerpTicker,
  type PoolSnapshot,
  type TradeRecord,
} from "./quant.js";

const CG_PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const CG_PUBLIC_BASE = "https://api.coingecko.com/api/v3";

function getHeaders(): { base: string; headers: Record<string, string> } {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (key) {
    return {
      base: CG_PRO_BASE,
      headers: {
        "x-cg-pro-api-key": key,
        Accept: "application/json",
        "User-Agent": "tailrisk-desk/1.0",
      },
    };
  }
  return {
    base: CG_PUBLIC_BASE,
    headers: {
      Accept: "application/json",
      "User-Agent": "tailrisk-desk/1.0",
    },
  };
}

async function cgFetch<T>(path: string): Promise<T> {
  const { base, headers } = getHeaders();
  const res = await fetch(`${base}${path}`, { headers });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`CoinGecko API ${res.status} on ${path}: ${body.slice(0, 180)}`);
  }
  return (await res.json()) as T;
}

interface RawPool {
  id?: string;
  attributes?: {
    address?: string;
    name?: string;
    base_token_price_usd?: string;
    quote_token_price_usd?: string;
    reserve_in_usd?: string;
    volume_usd?: { h24?: string };
    price_change_percentage?: { h24?: string };
    pool_created_at?: string | null;
    transactions?: {
      h24?: {
        buys?: number;
        sells?: number;
        buyers?: number;
        sellers?: number;
        unique_traders?: number;
      };
    };
  };
  relationships?: {
    dex?: { data?: { id?: string } };
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
  };
}

function parsePool(p: RawPool): PoolSnapshot {
  const a = p.attributes ?? {};
  const name = a.name ?? "UNKNOWN / SOL";
  const dex = p.relationships?.dex?.data?.id ?? "solana-dex";
  const parts = name.split("/").map((s) => s.trim());
  const baseSymbol = (parts[0] ?? "BASE").split(" ")[0];
  const quoteSymbol = (parts[1] ?? "QUOTE").split(" ")[0];
  const baseId = p.relationships?.base_token?.data?.id ?? "";
  const quoteId = p.relationships?.quote_token?.data?.id ?? "";
  const baseAddress = baseId.includes("_") ? baseId.split("_").slice(1).join("_") : baseId;
  const quoteAddress = quoteId.includes("_") ? quoteId.split("_").slice(1).join("_") : quoteId;
  const tx = a.transactions?.h24 ?? {};

  return {
    address: a.address ?? "",
    name,
    dex,
    baseSymbol,
    quoteSymbol,
    baseAddress,
    quoteAddress,
    priceUsd: Number(a.base_token_price_usd ?? 0) || 0,
    reserveUsd: Number(a.reserve_in_usd ?? 0) || 0,
    volume24hUsd: Number(a.volume_usd?.h24 ?? 0) || 0,
    priceChange24hPct: Number(a.price_change_percentage?.h24 ?? 0) || 0,
    feeTierBps: inferFeeTierBps(name, dex),
    poolCreatedAt: a.pool_created_at ?? null,
    buys24h: tx.buys ?? 0,
    sells24h: tx.sells ?? 0,
    buyers24h: tx.buyers ?? 0,
    sellers24h: tx.sellers ?? 0,
    uniqueTraders24h: tx.unique_traders ?? 0,
  };
}

export async function searchSolanaPools(query: string): Promise<PoolSnapshot[]> {
  const q = query.trim();
  const path = q
    ? `/onchain/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`
    : `/onchain/networks/solana/pools?page=1`;
  const data = await cgFetch<{ data?: RawPool[] }>(path);
  return (data.data ?? [])
    .map(parsePool)
    .filter((p) => p.address && p.reserveUsd > 0)
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd);
}

export async function fetchSolanaPool(poolAddress: string): Promise<PoolSnapshot> {
  const data = await cgFetch<{ data?: RawPool }>(
    `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}`,
  );
  if (!data.data) {
    throw new Error(`Pool not found on Solana: ${poolAddress}`);
  }
  return parsePool(data.data);
}

export async function fetchPoolOhlcvHours(
  poolAddress: string,
  limit = 168,
): Promise<OhlcvCandle[]> {
  const clamped = Math.max(12, Math.min(500, limit));
  const data = await cgFetch<{
    data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
  }>(
    `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/hour?aggregate=1&limit=${clamped}&currency=usd`,
  );
  const rows = data.data?.attributes?.ohlcv_list ?? [];
  return rows
    .map(([ts, open, high, low, close, volumeUsd]) => ({
      ts: Number(ts),
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volumeUsd: Number(volumeUsd),
    }))
    .filter((c) => c.close > 0);
}

export async function fetchPoolTrades(
  poolAddress: string,
  minVolumeUsd = 50,
): Promise<TradeRecord[]> {
  const data = await cgFetch<{
    data?: Array<{
      attributes?: {
        tx_hash?: string;
        tx_from_address?: string;
        block_timestamp?: string;
        kind?: string;
        volume_in_usd?: string;
        price_from_in_usd?: string;
        price_to_in_usd?: string;
      };
    }>;
  }>(
    `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/trades?trade_volume_in_usd_greater_than=${minVolumeUsd}`,
  );

  return (data.data ?? [])
    .map((row) => {
      const a = row.attributes ?? {};
      const kind: "buy" | "sell" = a.kind === "buy" ? "buy" : "sell";
      // For a buy, base token is "to" token; for a sell, base token is "from" token
      const execPrice =
        kind === "buy"
          ? Number(a.price_to_in_usd ?? 0)
          : Number(a.price_from_in_usd ?? 0);
      return {
        txHash: a.tx_hash ?? "",
        wallet: a.tx_from_address ?? "",
        blockTimestamp: a.block_timestamp ?? "",
        kind,
        volumeUsd: Number(a.volume_in_usd ?? 0) || 0,
        executionPriceUsd: execPrice || 0,
      };
    })
    .filter((t) => t.txHash && t.volumeUsd > 0 && t.executionPriceUsd > 0);
}

export async function fetchTokenPools(tokenAddress: string): Promise<PoolSnapshot[]> {
  const data = await cgFetch<{ data?: RawPool[] }>(
    `/onchain/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/pools?page=1`,
  );
  return (data.data ?? [])
    .map(parsePool)
    .filter((p) => p.address && p.reserveUsd > 0)
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd);
}

export async function fetchPerpDerivatives(asset = "SOL"): Promise<PerpTicker[]> {
  const rows = await cgFetch<
    Array<{
      market?: string;
      symbol?: string;
      index_id?: string;
      contract_type?: string;
      price?: string | number;
      index?: string | number;
      basis?: string | number;
      funding_rate?: string | number | null;
      open_interest?: string | number | null;
      volume_24h?: string | number | null;
    }>
  >("/derivatives?include_tickers=unexpired");

  const target = asset.toUpperCase();
  return (rows ?? [])
    .filter(
      (r) =>
        r.contract_type === "perpetual" &&
        String(r.index_id ?? "").toUpperCase() === target &&
        r.funding_rate !== null &&
        r.funding_rate !== undefined,
    )
    .map((r) => ({
      market: String(r.market ?? "Unknown"),
      symbol: String(r.symbol ?? ""),
      indexId: target,
      price: Number(r.price ?? 0) || 0,
      indexPrice: Number(r.index ?? 0) || 0,
      basisPct: Number(r.basis ?? 0) || 0,
      fundingRate8hPct: Number(r.funding_rate ?? 0) || 0,
      openInterestUsd: Number(r.open_interest ?? 0) || 0,
      volume24hUsd: Number(r.volume_24h ?? 0) || 0,
    }))
    .filter((t) => t.price > 0 && t.openInterestUsd > 0);
}
