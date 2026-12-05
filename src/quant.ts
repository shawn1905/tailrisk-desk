export interface OhlcvCandle {
  ts: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

export interface PoolSnapshot {
  address: string;
  name: string;
  dex: string;
  baseSymbol: string;
  quoteSymbol: string;
  baseAddress: string;
  quoteAddress: string;
  priceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  feeTierBps: number;
  poolCreatedAt: string | null;
  buys24h: number;
  sells24h: number;
  buyers24h: number;
  sellers24h: number;
  uniqueTraders24h: number;
}

export interface TradeRecord {
  txHash: string;
  wallet: string;
  blockTimestamp: string;
  kind: "buy" | "sell";
  volumeUsd: number;
  executionPriceUsd: number;
}

export interface StressRow {
  shockPct: number;
  shockedPrice: number;
  fullRangeIlPct: number;
  clmmIlPct: number;
  inRangeAfterShock: boolean;
  clmmIlUsd: number;
  breakEvenFeeDays: number | null;
}

export interface LpSimulationResult {
  positionUsd: number;
  feeTierBps: number;
  rangeWidthPct: number; // +/- % around entry price; 0 = full range
  entryPrice: number;
  exitPrice: number;
  lowerBound: number;
  upperBound: number;
  capitalEfficiency: number;
  candlesUsed: number;
  windowHours: number;
  timeInRangePct: number;
  realizedVolAnnualPct: number;
  maxDrawdownPct: number;
  hodlValueUsd: number;
  lpValueExFeesUsd: number;
  impermanentLossPct: number;
  impermanentLossUsd: number;
  estimatedFeesUsd: number;
  netLpValueUsd: number;
  netVsHodlUsd: number;
  netVsHodlPct: number;
  estimatedFeeAprPct: number;
  estimatedNetAprPct: number;
  feeToIlRatio: number | null;
  stressMatrix: StressRow[];
}

export interface SlippageTradeAudit {
  txHash: string;
  wallet: string;
  blockTimestamp: string;
  kind: "buy" | "sell";
  volumeUsd: number;
  executionPriceUsd: number;
  benchmarkPriceUsd: number;
  slippageBps: number;
  slippageUsd: number;
}

export interface ExecutionAuditResult {
  poolAddress: string;
  tradesAnalyzed: number;
  totalVolumeUsd: number;
  volumeWeightedSlippageBps: number;
  medianSlippageBps: number;
  p95SlippageBps: number;
  totalHiddenSlippageUsd: number;
  buyRatioPct: number;
  uniqueWalletCount: number;
  walletConcentrationPct: number;
  trades: SlippageTradeAudit[];
}

export interface RiskFlag {
  severity: "PASS" | "WARN" | "CRITICAL";
  code: string;
  message: string;
}

export interface RiskVerdict {
  verdict: "PASS" | "CAUTION" | "AVOID";
  score: number; // 0..100 (100 = cleanest risk profile)
  flags: RiskFlag[];
}

export interface PerpTicker {
  market: string;
  symbol: string;
  indexId: string;
  price: number;
  indexPrice: number;
  basisPct: number;
  fundingRate8hPct: number;
  openInterestUsd: number;
  volume24hUsd: number;
}

export interface PerpBasisRow extends PerpTicker {
  basisBps: number;
  annualizedFundingPct: number;
  hedgeSignal: "SHORT_PERP_EARN" | "LONG_PERP_EARN" | "NEUTRAL";
}

export interface PerpBasisSummary {
  asset: string;
  venuesAnalyzed: number;
  totalOpenInterestUsd: number;
  weightedFundingAnnPct: number;
  fundingSpreadAnnPct: number;
  maxBasisBps: number;
  divergenceAlert: boolean;
  rows: PerpBasisRow[];
}

export interface RwaAssetRow {
  ticker: string;
  category: "Tokenized Stock" | "Tokenized ETF" | "Yield RWA" | "Tokenized Gold";
  topPoolAddress: string;
  topPoolName: string;
  dex: string;
  priceUsd: number;
  medianPeerPriceUsd: number;
  premiumDiscountBps: number;
  reserveUsd: number;
  volume24hUsd: number;
  turnover24hPct: number;
  poolCount: number;
  liquidityStatus: "DEEP" | "MODERATE" | "THIN";
}

/** Infer DEX fee tier in basis points from pool name (e.g. "SOL / USDC 0.05%") or DEX/pair default. */
export function inferFeeTierBps(poolName: string, dex: string): number {
  const m = poolName.match(/(\d+(?:\.\d+)?)\s*%/);
  if (m) {
    const bps = Math.round(parseFloat(m[1]) * 100);
    if (bps >= 1 && bps <= 1000) return bps;
  }
  const upper = poolName.toUpperCase();
  const d = dex.toLowerCase();
  const isClmm =
    d.includes("clmm") || d.includes("orca") || d.includes("whirlpool") || d.includes("meteora") || d.includes("dlmm");
  // Blue-chip / stablecoin CLMM pools on Solana (Orca/Raydium CLMM/Meteora) typically run 0.04%-0.05%
  const isStable = upper.includes("USDC") || upper.includes("USDT");
  const isBluechip = upper.includes("SOL") || upper.includes("WBTC") || upper.includes("WETH") || upper.includes("JLP");
  if (isClmm && isStable && isBluechip) return 5;
  if (isClmm && upper.includes("USDC") && upper.includes("USDT")) return 1;
  if (d.includes("meteora")) return 20;
  if (d.includes("orca") || d.includes("whirlpool")) return 30;
  if (d.includes("clmm")) return 25;
  if (d.includes("pump")) return 25;
  return 25; // Raydium AMM standard 0.25%
}

/** Exact full-range constant-product AMM impermanent loss fraction (negative or 0). */
export function fullRangeIlFraction(priceRatio: number): number {
  if (priceRatio <= 0 || !Number.isFinite(priceRatio)) return -1;
  return (2 * Math.sqrt(priceRatio)) / (1 + priceRatio) - 1;
}

/**
 * Exact concentrated liquidity (Uniswap v3 / Raydium CLMM / Orca Whirlpool) position value
 * relative to a 50/50 HODL portfolio of the same initial value, for initial price P0 in [Pa, Pb].
 *
 * Returns:
 * - capitalEfficiency: fee multiplier vs full-range when in range (1 / (1 - sqrt(Pa/P0))) for symmetric range
 * - lpOverHodl: V_LP(P1) / V_HODL(P1)
 * - ilFraction: (V_LP(P1) - V_HODL(P1)) / V_HODL(P1) <= 0
 */
export function concentratedIl(
  p0: number,
  p1: number,
  pa: number,
  pb: number,
): { capitalEfficiency: number; lpOverHodl: number; ilFraction: number; inRange: boolean } {
  if (p0 <= 0 || p1 <= 0 || pa <= 0 || pb <= pa || p0 < pa || p0 > pb) {
    const il = fullRangeIlFraction(p1 / Math.max(p0, 1e-12));
    return { capitalEfficiency: 1, lpOverHodl: 1 + il, ilFraction: il, inRange: true };
  }

  const sp0 = Math.sqrt(p0);
  const spa = Math.sqrt(pa);
  const spb = Math.sqrt(pb);

  // At P0, unit liquidity L=1 holds:
  // x0 = (1/sp0 - 1/spb) base tokens, y0 = (sp0 - spa) quote tokens
  const x0 = 1 / sp0 - 1 / spb;
  const y0 = sp0 - spa;
  const v0 = x0 * p0 + y0;

  // Value of holding (x0, y0) at P1
  const vHodl = x0 * p1 + y0;

  // Value of CLMM position at P1
  let vLp: number;
  let inRange = false;
  if (p1 <= pa) {
    // 100% base token: x_max = 1/spa - 1/spb
    vLp = (1 / spa - 1 / spb) * p1;
  } else if (p1 >= pb) {
    // 100% quote token: y_max = spb - spa
    vLp = spb - spa;
  } else {
    inRange = true;
    const sp1 = Math.sqrt(p1);
    const x1 = 1 / sp1 - 1 / spb;
    const y1 = sp1 - spa;
    vLp = x1 * p1 + y1;
  }

  // Capital efficiency vs full-range for same initial USD value:
  // Full-range L_full for v0 is v0 / (2 * sp0), whereas CLMM has L_clmm = 1
  const lFull = v0 / (2 * sp0);
  const capitalEfficiency = Math.min(25, Math.max(1, 1 / lFull));

  const lpOverHodl = vHodl > 0 ? vLp / vHodl : 0;
  const ilFraction = Math.min(0, lpOverHodl - 1);
  return { capitalEfficiency, lpOverHodl, ilFraction, inRange };
}

/** Realized annualized volatility (%) and max drawdown (%) from hourly close prices. */
export function computeVolAndDrawdown(candles: OhlcvCandle[]): {
  realizedVolAnnualPct: number;
  maxDrawdownPct: number;
} {
  if (candles.length < 2) {
    return { realizedVolAnnualPct: 0, maxDrawdownPct: 0 };
  }
  const sorted = [...candles].sort((a, b) => a.ts - b.ts);
  const returns: number[] = [];
  let peak = sorted[0].close;
  let maxDd = 0;

  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i].close;
    if (c > peak) peak = c;
    if (peak > 0) {
      const dd = (peak - c) / peak;
      if (dd > maxDd) maxDd = dd;
    }
    if (i > 0 && sorted[i - 1].close > 0 && c > 0) {
      returns.push(Math.log(c / sorted[i - 1].close));
    }
  }

  if (returns.length < 2) {
    return { realizedVolAnnualPct: 0, maxDrawdownPct: Number((maxDd * 100).toFixed(2)) };
  }

  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance =
    returns.reduce((acc, r) => acc + (r - mean) * (r - mean), 0) / (returns.length - 1);
  // 8760 hours/year
  const annualVol = Math.sqrt(variance * 8760) * 100;
  return {
    realizedVolAnnualPct: Number(annualVol.toFixed(2)),
    maxDrawdownPct: Number((maxDd * 100).toFixed(2)),
  };
}

/**
 * Simulate LP position over real CoinGecko hourly OHLCV candles.
 * rangeWidthPct = 0 means full-range AMM; e.g. 20 means [0.80 * P0, 1.20 * P0].
 */
export function simulateLpPosition(
  pool: PoolSnapshot,
  candles: OhlcvCandle[],
  opts: { positionUsd?: number; feeTierBps?: number; rangeWidthPct?: number } = {},
): LpSimulationResult {
  const positionUsd = Math.max(100, opts.positionUsd ?? 10000);
  const feeTierBps = Math.max(1, opts.feeTierBps ?? pool.feeTierBps);
  const rangeWidthPct = Math.max(0, Math.min(95, opts.rangeWidthPct ?? 20));
  const feeRate = feeTierBps / 10000;

  const sorted = [...candles].sort((a, b) => a.ts - b.ts);
  const entryPrice = sorted.length > 0 ? sorted[0].open : pool.priceUsd;
  const exitPrice = sorted.length > 0 ? sorted[sorted.length - 1].close : pool.priceUsd;
  const lowerBound = rangeWidthPct > 0 ? entryPrice * (1 - rangeWidthPct / 100) : 0;
  const upperBound = rangeWidthPct > 0 ? entryPrice * (1 + rangeWidthPct / 100) : Number.POSITIVE_INFINITY;

  const { realizedVolAnnualPct, maxDrawdownPct } = computeVolAndDrawdown(sorted);

  // Compute capital efficiency & end-of-window IL
  let capitalEfficiency = 1;
  let ilFraction = 0;
  if (rangeWidthPct > 0) {
    const clmm = concentratedIl(entryPrice, exitPrice, lowerBound, upperBound);
    capitalEfficiency = clmm.capitalEfficiency;
    ilFraction = clmm.ilFraction;
  } else {
    ilFraction = fullRangeIlFraction(exitPrice / Math.max(entryPrice, 1e-12));
  }

  // Time in range & realized fees candle-by-candle
  const tvl = Math.max(pool.reserveUsd, 1);
  const shareOfPool = Math.min(0.5, positionUsd / (tvl + positionUsd));
  // Avoid double-counting capital efficiency on CLMM pools whose TVL is already concentrated around spot.
  // Apply a conservative active-liquidity share factor (<= 1.25x for tight CLMM ranges, 1.0x for full range).
  const isClmmDex =
    pool.dex.toLowerCase().includes("clmm") ||
    pool.dex.toLowerCase().includes("orca") ||
    pool.dex.toLowerCase().includes("whirlpool") ||
    pool.dex.toLowerCase().includes("meteora");
  const effectiveMultiplier =
    rangeWidthPct > 0
      ? isClmmDex
        ? Math.min(1.25, 0.85 + Math.log2(Math.max(1, capitalEfficiency)) * 0.12)
        : Math.min(1.8, Math.sqrt(capitalEfficiency))
      : 1;

  let inRangeCandles = 0;
  let estimatedFeesUsd = 0;
  for (const c of sorted) {
    const mid = (c.high + c.low) / 2;
    const inRange = rangeWidthPct === 0 || (mid >= lowerBound && mid <= upperBound);
    if (inRange) {
      inRangeCandles++;
      estimatedFeesUsd += c.volumeUsd * feeRate * shareOfPool * effectiveMultiplier;
    }
  }

  const windowHours = Math.max(1, sorted.length);
  const timeInRangePct = sorted.length > 0 ? (inRangeCandles / sorted.length) * 100 : 100;

  // Fallback to 24h volume if OHLCV candle volumes are sparse/zero
  if (estimatedFeesUsd === 0 && pool.volume24hUsd > 0) {
    estimatedFeesUsd =
      (pool.volume24hUsd / 24) * windowHours * feeRate * shareOfPool * effectiveMultiplier * (timeInRangePct / 100);
  }

  // HODL value of initial 50/50 deposit (or CLMM initial split)
  const priceRatio = entryPrice > 0 ? exitPrice / entryPrice : 1;
  const hodlValueUsd = positionUsd * (0.5 * priceRatio + 0.5);
  const lpValueExFeesUsd = hodlValueUsd * (1 + ilFraction);
  const impermanentLossUsd = lpValueExFeesUsd - hodlValueUsd;
  const netLpValueUsd = lpValueExFeesUsd + estimatedFeesUsd;
  const netVsHodlUsd = netLpValueUsd - hodlValueUsd;
  const netVsHodlPct = hodlValueUsd > 0 ? (netVsHodlUsd / hodlValueUsd) * 100 : 0;

  const annualFactor = 8760 / windowHours;
  const estimatedFeeAprPct = (estimatedFeesUsd / positionUsd) * annualFactor * 100;
  const estimatedNetAprPct = ((netLpValueUsd - positionUsd) / positionUsd) * annualFactor * 100;
  const absIlUsd = Math.abs(impermanentLossUsd);
  const feeToIlRatio = absIlUsd > 0.01 ? Number((estimatedFeesUsd / absIlUsd).toFixed(2)) : null;

  // Daily fee run-rate for stress break-even days
  const dailyFeeUsd =
    pool.volume24hUsd > 0
      ? pool.volume24hUsd * feeRate * shareOfPool * effectiveMultiplier
      : (estimatedFeesUsd / windowHours) * 24;

  const shocks = [-50, -30, -15, 15, 30, 50, 100];
  const stressMatrix: StressRow[] = shocks.map((shockPct) => {
    const shockedPrice = exitPrice * (1 + shockPct / 100);
    const fullIl = fullRangeIlFraction(1 + shockPct / 100);
    const sPa = rangeWidthPct > 0 ? exitPrice * (1 - rangeWidthPct / 100) : 0;
    const sPb = rangeWidthPct > 0 ? exitPrice * (1 + rangeWidthPct / 100) : Number.POSITIVE_INFINITY;
    const clmmS =
      rangeWidthPct > 0
        ? concentratedIl(exitPrice, shockedPrice, sPa, sPb)
        : { ilFraction: fullIl, inRange: true };
    const shockedHodl = positionUsd * (0.5 * (1 + shockPct / 100) + 0.5);
    const clmmIlUsd = shockedHodl * clmmS.ilFraction;
    const breakEvenFeeDays =
      dailyFeeUsd > 0.01 ? Number((Math.abs(clmmIlUsd) / dailyFeeUsd).toFixed(1)) : null;
    return {
      shockPct,
      shockedPrice: Number(shockedPrice.toPrecision(6)),
      fullRangeIlPct: Number((fullIl * 100).toFixed(2)),
      clmmIlPct: Number((clmmS.ilFraction * 100).toFixed(2)),
      inRangeAfterShock: clmmS.inRange,
      clmmIlUsd: Number(clmmIlUsd.toFixed(2)),
      breakEvenFeeDays,
    };
  });

  return {
    positionUsd,
    feeTierBps,
    rangeWidthPct,
    entryPrice: Number(entryPrice.toPrecision(6)),
    exitPrice: Number(exitPrice.toPrecision(6)),
    lowerBound: Number(lowerBound.toPrecision(6)),
    upperBound: Number.isFinite(upperBound) ? Number(upperBound.toPrecision(6)) : 0,
    capitalEfficiency: Number(capitalEfficiency.toFixed(2)),
    candlesUsed: sorted.length,
    windowHours,
    timeInRangePct: Number(timeInRangePct.toFixed(1)),
    realizedVolAnnualPct,
    maxDrawdownPct,
    hodlValueUsd: Number(hodlValueUsd.toFixed(2)),
    lpValueExFeesUsd: Number(lpValueExFeesUsd.toFixed(2)),
    impermanentLossPct: Number((ilFraction * 100).toFixed(2)),
    impermanentLossUsd: Number(impermanentLossUsd.toFixed(2)),
    estimatedFeesUsd: Number(estimatedFeesUsd.toFixed(2)),
    netLpValueUsd: Number(netLpValueUsd.toFixed(2)),
    netVsHodlUsd: Number(netVsHodlUsd.toFixed(2)),
    netVsHodlPct: Number(netVsHodlPct.toFixed(2)),
    estimatedFeeAprPct: Number(estimatedFeeAprPct.toFixed(1)),
    estimatedNetAprPct: Number(estimatedNetAprPct.toFixed(1)),
    feeToIlRatio,
    stressMatrix,
  };
}

/**
 * Audit real Solana swap execution quality by comparing each fill price
 * against the corresponding CoinGecko hourly OHLCV candle midpoint/close.
 * Positive slippageBps = worse than benchmark (hidden execution cost).
 */
export function auditExecutionSlippage(
  poolAddress: string,
  trades: TradeRecord[],
  candles: OhlcvCandle[],
  walletFilter?: string,
): ExecutionAuditResult {
  const sortedCandles = [...candles].sort((a, b) => a.ts - b.ts);
  const fallbackBench = sortedCandles.length > 0 ? sortedCandles[sortedCandles.length - 1].close : 0;

  const filtered = walletFilter
    ? trades.filter((t) => t.wallet.toLowerCase() === walletFilter.trim().toLowerCase())
    : trades;

  const findBenchmark = (isoTs: string): number => {
    const sec = Math.floor(Date.parse(isoTs) / 1000);
    if (!Number.isFinite(sec) || sortedCandles.length === 0) return fallbackBench;
    // Find nearest hourly candle <= sec
    let best = sortedCandles[0];
    for (const c of sortedCandles) {
      if (c.ts <= sec) best = c;
      else break;
    }
    return (best.open + best.close) / 2;
  };

  const audited: SlippageTradeAudit[] = [];
  const walletVol = new Map<string, number>();
  let buyVol = 0;
  let totalVol = 0;

  for (const t of filtered) {
    if (t.volumeUsd <= 0 || t.executionPriceUsd <= 0) continue;
    const bench = findBenchmark(t.blockTimestamp);
    if (bench <= 0) continue;
    // Buy above benchmark => positive slippage; Sell below benchmark => positive slippage
    const rawDiff =
      t.kind === "buy"
        ? (t.executionPriceUsd - bench) / bench
        : (bench - t.executionPriceUsd) / bench;
    // Clamp extreme outlier glitches (>25%) to avoid stale candle distortion
    const clampedDiff = Math.max(-0.25, Math.min(0.25, rawDiff));
    const slippageBps = Number((clampedDiff * 10000).toFixed(1));
    const slippageUsd = Number((t.volumeUsd * clampedDiff).toFixed(2));

    audited.push({
      txHash: t.txHash,
      wallet: t.wallet,
      blockTimestamp: t.blockTimestamp,
      kind: t.kind,
      volumeUsd: Number(t.volumeUsd.toFixed(2)),
      executionPriceUsd: Number(t.executionPriceUsd.toPrecision(6)),
      benchmarkPriceUsd: Number(bench.toPrecision(6)),
      slippageBps,
      slippageUsd,
    });
    totalVol += t.volumeUsd;
    if (t.kind === "buy") buyVol += t.volumeUsd;
    walletVol.set(t.wallet, (walletVol.get(t.wallet) ?? 0) + t.volumeUsd);
  }

  const bpsSorted = audited.map((a) => a.slippageBps).sort((a, b) => a - b);
  const medianSlippageBps =
    bpsSorted.length > 0 ? bpsSorted[Math.floor(bpsSorted.length / 2)] : 0;
  const p95SlippageBps =
    bpsSorted.length > 0 ? bpsSorted[Math.min(bpsSorted.length - 1, Math.floor(bpsSorted.length * 0.95))] : 0;
  const totalHiddenSlippageUsd = audited.reduce((s, a) => s + a.slippageUsd, 0);
  const volumeWeightedSlippageBps =
    totalVol > 0 ? (totalHiddenSlippageUsd / totalVol) * 10000 : 0;

  const topWalletVol = walletVol.size > 0 ? Math.max(...walletVol.values()) : 0;
  const walletConcentrationPct = totalVol > 0 ? (topWalletVol / totalVol) * 100 : 0;

  return {
    poolAddress,
    tradesAnalyzed: audited.length,
    totalVolumeUsd: Number(totalVol.toFixed(2)),
    volumeWeightedSlippageBps: Number(volumeWeightedSlippageBps.toFixed(1)),
    medianSlippageBps: Number(medianSlippageBps.toFixed(1)),
    p95SlippageBps: Number(p95SlippageBps.toFixed(1)),
    totalHiddenSlippageUsd: Number(totalHiddenSlippageUsd.toFixed(2)),
    buyRatioPct: totalVol > 0 ? Number(((buyVol / totalVol) * 100).toFixed(1)) : 50,
    uniqueWalletCount: walletVol.size,
    walletConcentrationPct: Number(walletConcentrationPct.toFixed(1)),
    trades: audited.slice(0, 25),
  };
}

/** Deterministic risk guardrail assessment for a Solana LP pool & simulation. */
export function evaluatePoolRisk(
  pool: PoolSnapshot,
  sim: LpSimulationResult,
  exec: ExecutionAuditResult,
): RiskVerdict {
  const flags: RiskFlag[] = [];
  let score = 100;

  // 1. Liquidity / TVL depth
  if (pool.reserveUsd < 50_000) {
    score -= 35;
    flags.push({
      severity: "CRITICAL",
      code: "THIN_TVL",
      message: `Pool TVL is $${Math.round(pool.reserveUsd).toLocaleString()} (< $50k) — extreme exit slippage & rug risk.`,
    });
  } else if (pool.reserveUsd < 250_000) {
    score -= 15;
    flags.push({
      severity: "WARN",
      code: "MODERATE_TVL",
      message: `Pool TVL is $${Math.round(pool.reserveUsd).toLocaleString()} (< $250k) — size LP positions conservatively.`,
    });
  } else {
    flags.push({
      severity: "PASS",
      code: "DEEP_TVL",
      message: `Healthy liquidity depth ($${Math.round(pool.reserveUsd).toLocaleString()} TVL).`,
    });
  }

  // 2. Pool age
  if (pool.poolCreatedAt) {
    const ageDays = (Date.now() - Date.parse(pool.poolCreatedAt)) / (1000 * 60 * 60 * 24);
    if (Number.isFinite(ageDays) && ageDays < 7) {
      score -= 25;
      flags.push({
        severity: "CRITICAL",
        code: "NEW_POOL",
        message: `Pool is only ${ageDays.toFixed(1)} days old (< 7d) — elevated tail/mercenary liquidity risk.`,
      });
    } else if (Number.isFinite(ageDays) && ageDays < 30) {
      score -= 10;
      flags.push({
        severity: "WARN",
        code: "YOUNG_POOL",
        message: `Pool age is ${Math.round(ageDays)} days (< 30d).`,
      });
    }
  }

  // 3. Realized volatility & Time-in-range
  if (sim.realizedVolAnnualPct > 180) {
    score -= 20;
    flags.push({
      severity: "CRITICAL",
      code: "EXTREME_VOL",
      message: `Annualized realized volatility is ${sim.realizedVolAnnualPct}% (> 180%) — wide CLMM range required.`,
    });
  } else if (sim.realizedVolAnnualPct > 100) {
    score -= 10;
    flags.push({
      severity: "WARN",
      code: "HIGH_VOL",
      message: `Elevated realized volatility (${sim.realizedVolAnnualPct}% ann.).`,
    });
  }

  if (sim.rangeWidthPct > 0 && sim.timeInRangePct < 50) {
    score -= 15;
    flags.push({
      severity: "WARN",
      code: "LOW_IN_RANGE",
      message: `Selected ±${sim.rangeWidthPct}% range stayed active only ${sim.timeInRangePct}% of the window.`,
    });
  }

  // 4. Net LP vs HODL check
  if (sim.netVsHodlUsd < 0) {
    score -= 15;
    flags.push({
      severity: "WARN",
      code: "NEGATIVE_NET_ALPHA",
      message: `Historical fees ($${sim.estimatedFeesUsd}) did not offset IL ($${sim.impermanentLossUsd}) over this window.`,
    });
  } else {
    flags.push({
      severity: "PASS",
      code: "POSITIVE_FEE_CARRY",
      message: `Historical fees ($${sim.estimatedFeesUsd}) exceeded IL ($${sim.impermanentLossUsd}) by +$${sim.netVsHodlUsd}.`,
    });
  }

  // 5. Execution & trader concentration
  if (exec.tradesAnalyzed >= 5 && exec.walletConcentrationPct > 45) {
    score -= 15;
    flags.push({
      severity: "WARN",
      code: "WHALE_FLOW_CONCENTRATION",
      message: `Single wallet accounts for ${exec.walletConcentrationPct}% of recent swap volume — toxic/wash flow risk.`,
    });
  }

  score = Math.max(0, Math.min(100, score));
  const hasCritical = flags.some((f) => f.severity === "CRITICAL");
  const verdict: RiskVerdict["verdict"] =
    hasCritical || score < 50 ? "AVOID" : score < 75 ? "CAUTION" : "PASS";

  return { verdict, score, flags };
}

/**
 * Analyze perpetual futures funding rates and spot-perp basis across venues
 * for delta-neutral LP hedging & cross-venue divergence detection.
 * Assumes standard 8h funding interval (3 * 365 = 1095 periods/year).
 */
export function analyzePerpBasis(asset: string, tickers: PerpTicker[]): PerpBasisSummary {
  const valid = tickers
    .filter((t) => t.price > 0 && t.openInterestUsd > 0 && Number.isFinite(t.fundingRate8hPct))
    .sort((a, b) => b.openInterestUsd - a.openInterestUsd)
    .slice(0, 10);

  const rows: PerpBasisRow[] = valid.map((t) => {
    const basisBps =
      t.indexPrice > 0
        ? Number((((t.price - t.indexPrice) / t.indexPrice) * 10000).toFixed(1))
        : Number((t.basisPct * 100).toFixed(1));
    // CoinGecko funding_rate is already in percent per 8h (e.g. 0.01 = 0.01% per 8h)
    const annualizedFundingPct = Number((t.fundingRate8hPct * 3 * 365).toFixed(2));
    const hedgeSignal: PerpBasisRow["hedgeSignal"] =
      annualizedFundingPct >= 10
        ? "SHORT_PERP_EARN"
        : annualizedFundingPct <= -10
          ? "LONG_PERP_EARN"
          : "NEUTRAL";
    return { ...t, basisBps, annualizedFundingPct, hedgeSignal };
  });

  const totalOpenInterestUsd = rows.reduce((s, r) => s + r.openInterestUsd, 0);
  const weightedFundingAnnPct =
    totalOpenInterestUsd > 0
      ? Number(
          (
            rows.reduce((s, r) => s + r.annualizedFundingPct * r.openInterestUsd, 0) /
            totalOpenInterestUsd
          ).toFixed(2),
        )
      : 0;

  const annVals = rows.map((r) => r.annualizedFundingPct);
  const fundingSpreadAnnPct =
    annVals.length >= 2 ? Number((Math.max(...annVals) - Math.min(...annVals)).toFixed(2)) : 0;
  const maxBasisBps =
    rows.length > 0 ? Number(Math.max(...rows.map((r) => Math.abs(r.basisBps))).toFixed(1)) : 0;

  return {
    asset: asset.toUpperCase(),
    venuesAnalyzed: rows.length,
    totalOpenInterestUsd: Math.round(totalOpenInterestUsd),
    weightedFundingAnnPct,
    fundingSpreadAnnPct,
    maxBasisBps,
    divergenceAlert: fundingSpreadAnnPct >= 8 || maxBasisBps >= 35,
    rows,
  };
}

/**
 * Compute Solana Tokenized Stock / RWA cross-pool reference spread & liquidity depth.
 * Compares the deepest pool's spot price against the median across all active Solana pools
 * for the same tokenized asset to surface on-chain pricing dispersion.
 */
export function analyzeRwaAsset(
  ticker: string,
  category: RwaAssetRow["category"],
  pools: PoolSnapshot[],
): RwaAssetRow | null {
  const valid = pools
    .filter((p) => p.priceUsd > 0 && p.reserveUsd > 1000)
    .sort((a, b) => b.reserveUsd - a.reserveUsd);
  if (valid.length === 0) return null;

  const top = valid[0];
  const prices = valid
    .slice(0, 5)
    .map((p) => p.priceUsd)
    .sort((a, b) => a - b);
  const medianPeerPriceUsd = prices[Math.floor(prices.length / 2)];
  const rawSpread =
    medianPeerPriceUsd > 0 ? ((top.priceUsd - medianPeerPriceUsd) / medianPeerPriceUsd) * 10000 : 0;
  const premiumDiscountBps = Number(Math.max(-500, Math.min(500, rawSpread)).toFixed(1));
  const turnover24hPct = top.reserveUsd > 0 ? Number(((top.volume24hUsd / top.reserveUsd) * 100).toFixed(1)) : 0;
  const liquidityStatus: RwaAssetRow["liquidityStatus"] =
    top.reserveUsd >= 500_000 ? "DEEP" : top.reserveUsd >= 100_000 ? "MODERATE" : "THIN";

  return {
    ticker,
    category,
    topPoolAddress: top.address,
    topPoolName: top.name,
    dex: top.dex,
    priceUsd: Number(top.priceUsd.toPrecision(6)),
    medianPeerPriceUsd: Number(medianPeerPriceUsd.toPrecision(6)),
    premiumDiscountBps,
    reserveUsd: Math.round(top.reserveUsd),
    volume24hUsd: Math.round(top.volume24hUsd),
    turnover24hPct,
    poolCount: valid.length,
    liquidityStatus,
  };
}
