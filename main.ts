// DipScalp — a cbBTC (CBBTC/USDC) scalp bot for the make.fun BTC 4h scalp race.
//
// Idea, in one paragraph: the dev window's 1-minute bars are mostly noise, but
// sharp 1-minute drops bounce. The bot therefore stays mostly long (a $700 core
// bought on the first bar, so it rides the market's drift) and keeps $300 of
// cash in reserve to buy the dips: whenever a bar closes more than 12 bps below
// its own open, it buys $100 slices of CBBTC (up to three at a time), and it
// sells each slice eight bars later, when the bounce has usually played out. A
// 60-minute trend filter refuses dip buys while the market is in a crash
// (60-minute return below -50 bps), because dips inside a waterfall do not
// bounce, they keep falling. Every buy and sell is a $100 lot (sells are sized
// at $108 of value so the fill stays above the $100 minimum notional even if
// the next open ticks down), which keeps the per-trade cost — 4 bps fee,
// 2 bps slippage, ~2 bps of pool impact at this size — as small as the rules
// allow. The bot is fully deterministic: no clock, no randomness, no network,
// no files; every decision is a pure function of the bars it has seen.
//
// Backtest on the published 24-hour dev window (1,440 bars, local grade):
// net PnL about +$1.95, 49 filled trades, max drawdown about 1.6%.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

// --- sizes, all in micro-USDC (1 USDC = 1_000_000 quote units) ----------------
const LOT_USDC = 100n * 1_000_000n; // one trade lot: $100, the minimum buy
const SELL_USD = 108n * 1_000_000n; // value sold per slice exit (buffer over $100)
const CORE_LOTS = 7; // $700 core bought on the first bar
const MAX_SLICES = 3; // at most three dip slices open at once
const SLIPPAGE_BPS = 100; // generous cap; real fills move only a few bps

// --- signal thresholds, in basis points --------------------------------------
const DIP_BPS = 12; // a bar is a dip when close < open by more than this
const CRASH_BPS = 50; // 60-minute return below this blocks dip buys
const HOLD_BARS = 8; // bars a dip slice is held before it is sold

const symbol = 'CBBTC';

// Closes in USDC as plain numbers (only used for signals, never for amounts).
const closes: number[] = [];
// Entry bar (batch seq) of each open dip slice, oldest first.
const slices: number[] = [];

function barClose(state: BarsState): number | null {
  const close = state.close(symbol);
  if (close === null) return null;
  const meta = state.symbols.get(symbol);
  if (meta === undefined) return null;
  // Price integers are at price_scale; convert to USDC for signal math.
  return Number(close) / 10 ** meta.price_scale;
}

function qtyForValue(state: BarsState, usdMicro: bigint, price: bigint): bigint {
  const meta = state.symbols.get(symbol);
  if (meta === undefined) return 0n;
  const quoteScale = state.hello.capital.quote_scale;
  // qty = usdMicro * 10^(qty_scale + price_scale) / (price * 10^quote_scale)
  return (usdMicro * 10n ** BigInt(meta.qty_scale + meta.price_scale)) /
    (price * 10n ** BigInt(quoteScale));
}

await runBars({
  onBatch(state: BarsState, _batch: Batch): OrderInput[] {
    const close = barClose(state);
    if (close === null) return [];
    closes.push(close);
    const orders: OrderInput[] = [];

    // First bar: buy the core in $100 lots.
    if (state.seq === 0) {
      for (let i = 0; i < CORE_LOTS; i++) {
        orders.push({ side: 'buy', symbol, notional_quote_units: LOT_USDC, max_slippage_bps: SLIPPAGE_BPS });
      }
      return orders;
    }

    const price = state.close(symbol);
    if (price === null) return orders;

    // Sell every dip slice that has been held long enough. A slice is sold
    // for $108 of value at the latest close, so the fill stays above the
    // $100 minimum notional even if the next open ticks down a little.
    for (let i = slices.length - 1; i >= 0; i--) {
      const entryBar = slices[i];
      if (entryBar === undefined) continue;
      if (state.seq - entryBar >= HOLD_BARS) {
        const held = state.positions.get(symbol);
        if (held !== undefined && held.qty > 0n) {
          const value = state.value(symbol, held.qty, price);
          if (value <= SELL_USD) {
            // Selling the whole position empties it, which the minimum
            // notional rule allows whatever it is worth.
            orders.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: SLIPPAGE_BPS });
          } else {
            orders.push({ side: 'sell', symbol, qty: qtyForValue(state, SELL_USD, price), max_slippage_bps: SLIPPAGE_BPS });
          }
        }
        slices.splice(i, 1);
      }
    }

    // Dip signal: this bar closed sharply below its own open. The crash
    // filter needs 60 bars of history; before that, dip buys are allowed.
    const bar = state.latest.get(symbol);
    if (bar === undefined) return orders;
    const open = Number(BigInt(bar.o)) / 10 ** (state.symbols.get(symbol)?.price_scale ?? 5);
    const dipBps = ((close - open) / open) * 10_000;
    let inCrash = false;
    if (closes.length > 60) {
      const hourAgo = closes[closes.length - 61];
      if (hourAgo !== undefined && hourAgo > 0) {
        const ret60Bps = ((close - hourAgo) / hourAgo) * 10_000;
        inCrash = ret60Bps < -CRASH_BPS;
      }
    }
    if (dipBps < -DIP_BPS && !inCrash && slices.length < MAX_SLICES) {
      const lots = Math.min(
        MAX_SLICES - slices.length,
        Number(state.cash / LOT_USDC),
      );
      for (let i = 0; i < lots; i++) {
        orders.push({ side: 'buy', symbol, notional_quote_units: LOT_USDC, max_slippage_bps: SLIPPAGE_BPS });
        slices.push(state.seq);
      }
    }

    return orders;
  },
});
