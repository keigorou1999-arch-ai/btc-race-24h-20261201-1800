// Trend rider: a long-only cbBTC/USDC bot for make.fun's 24-hour BTC race.
//
// Each batch carries one closed 1-minute bar. The bot keeps an EMA of closes and
// stays long while the price trends above it, with a trailing stop under the
// best close seen since entry. All maths on prices is plain float64 + - * /,
// so the same bars give the same orders on every run (no clock, no randomness).

import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const SPAN = 120;          // EMA span in bars (minutes)
const ENTER_BAND = 0.0005; // enter when close is this far above the EMA
const TRAIL = 0.015;       // exit when close falls this far under the peak since entry (1.5% ~ 6x round-trip cost)
const MAX_SLIPPAGE_BPS = 150;

let ema: number | null = null;
let seen = 0;
let peak = 0;

await runBars({
  onBatch(state, batch) {
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    const c = Number(bar.c);
    seen++;
    ema = ema === null ? c : ema + (2 / (SPAN + 1)) * (c - ema);
    if (state.warmingUp) return [];

    const held = state.positions.get(SYMBOL);
    const orders: OrderInput[] = [];
    if (held !== undefined && held.qty > 0n) {
      if (c > peak) peak = c;
      if (c < peak * (1 - TRAIL)) {
        orders.push({ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      }
    } else if (seen >= 30 && c > ema * (1 + ENTER_BAND)) {
      const spend = state.cash;
      if (spend >= BigInt(state.hello.fees.min_notional_quote_units)) {
        peak = c;
        orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS });
      }
    }
    return orders;
  },
});
