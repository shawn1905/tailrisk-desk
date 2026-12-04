import test from "node:test";
import assert from "node:assert/strict";
import {
  auditExecutionSlippage,
  computeVolAndDrawdown,
  concentratedIl,
  evaluatePoolRisk,
  fullRangeIlFraction,
  inferFeeTierBps,
  simulateLpPosition,
  type OhlcvCandle,
  type PoolSnapshot,
  type TradeRecord,
} from "../src/quant.js";

test("full-range AMM impermanent loss matches exact analytical formula", () => {
  // At k = 1 (no price change), IL = 0
  assert.equal(fullRangeIlFraction(1), 0);
  // At k = 2 (+100% price), IL = 2*sqrt(2)/3 - 1 ≈ -5.7191%
  const il2 = fullRangeIlFraction(2);
  assert.ok(Math.abs(il2 - -0.0571909584) < 1e-6);
  // At k = 0.5 (-50% price), IL is symmetric ≈ -5.7191%
  const ilHalf = fullRangeIlFraction(0.5);
  assert.ok(Math.abs(ilHalf - il2) < 1e-9);
});

test("concentrated liquidity IL amplifies both capital efficiency and out-of-range IL", () => {
  const res = concentratedIl(100, 120, 80, 125);
  assert.ok(res.capitalEfficiency > 5, `expected high capital efficiency, got ${res.capitalEfficiency}`);
  assert.equal(res.inRange, true);
  assert.ok(res.ilFraction < fullRangeIlFraction(1.2), "CLMM IL should exceed full-range IL at +20%");

  // Out-of-range downside shock (-30%, P1=70 < Pa=80)
  const out = concentratedIl(100, 70, 80, 125);
  assert.equal(out.inRange, false);
  assert.ok(out.ilFraction < -0.05);
});

test("fee tier inference parses pool names and falls back by DEX", () => {
  assert.equal(inferFeeTierBps("SOL / USDC 0.05%", "raydium-clmm"), 5);
  assert.equal(inferFeeTierBps("JUP / SOL 0.30%", "orca"), 30);
  assert.equal(inferFeeTierBps("BONK / SOL", "meteora"), 20);
  assert.equal(inferFeeTierBps("RAY / USDC", "raydium"), 25);
});

test("LP simulation + stress matrix + risk guardrails produce consistent outputs", () => {
  const pool: PoolSnapshot = {
    address: "So11111111111111111111111111111111111111112",
    name: "SOL / USDC 0.05%",
    dex: "raydium-clmm",
    baseSymbol: "SOL",
    quoteSymbol: "USDC",
    baseAddress: "So11111111111111111111111111111111111111112",
    quoteAddress: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    priceUsd: 150,
    reserveUsd: 1_500_000,
    volume24hUsd: 25_000_000,
    priceChange24hPct: 2.5,
    feeTierBps: 5,
    poolCreatedAt: "2024-01-01T00:00:00Z",
    buys24h: 1200,
    sells24h: 1100,
    buyers24h: 400,
    sellers24h: 380,
    uniqueTraders24h: 700,
  };

  const candles: OhlcvCandle[] = Array.from({ length: 48 }, (_, i) => {
    const p = 150 + Math.sin(i / 4) * 4;
    return {
      ts: 1_796_000_000 + i * 3600,
      open: p,
      high: p + 1.5,
      low: p - 1.5,
      close: p + 0.2,
      volumeUsd: 1_000_000,
    };
  });

  const sim = simulateLpPosition(pool, candles, { positionUsd: 10000, rangeWidthPct: 15 });
  assert.equal(sim.candlesUsed, 48);
  assert.equal(sim.timeInRangePct, 100);
  assert.ok(sim.estimatedFeesUsd > 0);
  assert.equal(sim.stressMatrix.length, 7);
  assert.ok(sim.stressMatrix[0].shockPct === -50 && sim.stressMatrix[0].inRangeAfterShock === false);

  const vol = computeVolAndDrawdown(candles);
  assert.ok(vol.realizedVolAnnualPct > 0);
  assert.ok(vol.maxDrawdownPct > 0);

  const trades: TradeRecord[] = [
    {
      txHash: "tx1",
      wallet: "WalletA",
      blockTimestamp: new Date(1_796_000_000 * 1000).toISOString(),
      kind: "buy",
      volumeUsd: 5000,
      executionPriceUsd: 150.75, // ~50 bps above ~150.1 bench
    },
    {
      txHash: "tx2",
      wallet: "WalletB",
      blockTimestamp: new Date((1_796_000_000 + 3600) * 1000).toISOString(),
      kind: "sell",
      volumeUsd: 5000,
      executionPriceUsd: 150.2,
    },
  ];

  const audit = auditExecutionSlippage(pool.address, trades, candles);
  assert.equal(audit.tradesAnalyzed, 2);
  assert.equal(audit.uniqueWalletCount, 2);
  assert.equal(audit.totalVolumeUsd, 10000);

  const risk = evaluatePoolRisk(pool, sim, audit);
  assert.ok(["PASS", "CAUTION", "AVOID"].includes(risk.verdict));
  assert.ok(risk.flags.some((f) => f.code === "DEEP_TVL"));
});

test("risk guardrails flag thin TVL and new pools as AVOID", () => {
  const thinPool: PoolSnapshot = {
    address: "ThinPool1111111111111111111111111111111111",
    name: "MEME / SOL",
    dex: "pumpswap",
    baseSymbol: "MEME",
    quoteSymbol: "SOL",
    baseAddress: "MemeMint",
    quoteAddress: "SolMint",
    priceUsd: 0.01,
    reserveUsd: 12_000,
    volume24hUsd: 80_000,
    priceChange24hPct: -40,
    feeTierBps: 25,
    poolCreatedAt: new Date(Date.now() - 2 * 86400 * 1000).toISOString(),
    buys24h: 10,
    sells24h: 40,
    buyers24h: 5,
    sellers24h: 15,
    uniqueTraders24h: 18,
  };
  const candles: OhlcvCandle[] = [
    { ts: 1_796_000_000, open: 0.01, high: 0.012, low: 0.009, close: 0.01, volumeUsd: 2000 },
    { ts: 1_796_003_600, open: 0.01, high: 0.01, low: 0.005, close: 0.006, volumeUsd: 4000 },
  ];
  const sim = simulateLpPosition(thinPool, candles, { positionUsd: 5000, rangeWidthPct: 10 });
  const audit = auditExecutionSlippage(thinPool.address, [], candles);
  const risk = evaluatePoolRisk(thinPool, sim, audit);
  assert.equal(risk.verdict, "AVOID");
  assert.ok(risk.flags.some((f) => f.code === "THIN_TVL"));
  assert.ok(risk.flags.some((f) => f.code === "NEW_POOL"));
});
