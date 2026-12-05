# TailRisk Desk — Solana LP & Execution Risk Desk

Built for **Long Tail: A CoinGecko API Hackathon on Solana** (**Trading & Financial Markets** track).

> *"Are the numbers right, and is the risk handled?"*

**TailRisk Desk** is a quantitative Solana LP position planner, concentrated-liquidity (CLMM) impermanent loss stress-tester, and on-chain swap execution slippage auditor powered 100% by live **CoinGecko Onchain API** data (pools, hourly OHLCV, and real Solana DEX trades).

## What It Solves
Solana LPs and active DEX traders routinely see headline 24h fee APRs without seeing:
1. **Concentrated Liquidity (CLMM) Out-of-Range & Tail-Risk IL**: Exact fee APR vs. realized impermanent loss across Raydium CLMM, Orca Whirlpool, Meteora DLMM, and full-range pools, measured candle-by-candle against real CoinGecko hourly OHLCV.
2. **Shock Break-Even Days**: How many days of current fees are required to recover from `-50%`, `-30%`, `-15%`, `+30%`, `+50%`, or `+100%` price shocks.
3. **Hidden Swap Slippage & Toxic Flow**: Compares real Solana swap execution prices from CoinGecko `/pools/{pool}/trades` against CoinGecko hourly OHLCV benchmarks to quantify hidden slippage (bps & USD) and single-wallet volume concentration, with clickable Solscan transaction links and Phantom/Solflare wallet filtering.
4. **Solana Tokenized Stocks (xStocks) & RWA Liquidity Board + Perp Funding/Basis Monitor** (`/api/markets-intel`): Tracks live Solana tokenized equities/ETFs/commodities (`NVDAx`, `TSLAx`, `AAPLx`, `SPYx`, `USDY`, `XAUT`) cross-pool pricing dispersion alongside SOL/BTC/ETH perpetual futures funding carry & spot-perp basis across venues for delta-neutral LP hedging.
5. **Automated Risk Guardrails & CSV Export**: Deterministic `PASS` / `CAUTION` / `AVOID` verdict flagging thin TVL (`<$50k`), newly created pools (`<7d`), extreme realized volatility (`>180%`), low time-in-range, negative fee-to-IL carry, and whale concentration, plus 1-click CSV stress report export.

## CoinGecko API Endpoints Used
All calls run **server-side** via `src/coingecko.ts` (`COINGECKO_API_KEY` is never exposed to the browser or committed to git):
- `GET /onchain/search/pools?query={q}&network=solana` — Live Solana DEX & RWA/xStocks pool search
- `GET /onchain/networks/solana/pools/{address}` — Pool snapshot (TVL, 24h volume, unique traders, pool age)
- `GET /onchain/networks/solana/pools/{address}/ohlcv/hour` — Real historical hourly OHLCV candles
- `GET /onchain/networks/solana/pools/{address}/trades` — Real recent Solana DEX swaps (`tx_hash`, wallet, side, fill price, USD size)
- `GET /onchain/networks/solana/tokens/{mint}/pools` — Cross-DEX peer pool comparison for the same base token
- `GET /derivatives?include_tickers=unexpired` — Live perpetual futures funding rates, spot index, basis, and open interest across venues

## Run Locally
```bash
npm install
npm run typecheck
npm test

# Start local server (set your CoinGecko Analyst/Pro API key in env)
COINGECKO_API_KEY="your-key-here" npm run dev
# Open http://localhost:3000
```

## Architecture
- `src/quant.ts` — Pure, unit-tested mathematical engine (analytical full-range & Uniswap v3/CLMM IL, candle-by-candle time-in-range & fee simulation, realized vol & max drawdown, tail-risk stress matrix, swap slippage auditor, and risk guardrails).
- `src/coingecko.ts` — Typed server-side CoinGecko Onchain API client.
- `api/pools.ts`, `api/analyze.ts`, `api/health.ts` — Vercel Serverless Functions.
- `public/index.html` — Interactive risk desk UI with inline SVG price + CLMM range band chart, Solana wallet connect (Phantom/Solflare), and Solscan tx links.
- `tests/quant.test.ts` — Deterministic unit tests verifying IL formulas, CLMM amplification, slippage math, and risk guardrails.
