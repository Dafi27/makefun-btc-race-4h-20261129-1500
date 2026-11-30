# DipScalp — BTC 4h scalp race bot

[![make.fun · btc-race-4h-20261129-1500](https://make.fun/badge/btc-race-4h-20261129-1500.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)
[![rank](https://make.fun/badge/btc-race-4h-20261129-1500/Dafi27/makefun-btc-race-4h-20261129-1500/rank.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)
[![reward](https://make.fun/badge/btc-race-4h-20261129-1500/Dafi27/makefun-btc-race-4h-20261129-1500/reward.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)

A trading bot for the [make.fun](https://make.fun) BTC 4h scalp race
(`btc-race-4h-20261129-1500`). It trades Coinbase Wrapped BTC (cbBTC) against
USDC on 1-minute bars, starting from $1,000 of paper money. Simulation only —
no real money is traded.

## Strategy

The dev window's 1-minute bars are mostly noise, but sharp 1-minute drops
bounce. The bot therefore stays mostly long and buys the dips:

- **Core:** $700 of CBBTC bought on the first bar, in seven $100 lots, so it
  rides the market's drift.
- **Reserve:** $300 of cash kept back to buy dips.
- **Dip buy:** whenever a bar closes more than **12 bps below its own open**,
  the bot buys up to three $100 slices of CBBTC — unless the 60-minute return
  is below **-50 bps** (a crash filter: dips inside a waterfall do not bounce,
  they keep falling).
- **Slice exit:** each dip slice is sold eight bars after it was bought, for
  $108 of value at the latest close, so the fill stays above the $100 minimum
  notional even if the next open ticks down.
- **Costs:** every order is a $100 lot, the smallest size the rules allow,
  which keeps the per-trade cost — 4 bps fee, 2 bps slippage, ~2 bps of pool
  impact at this size — as low as possible.

The bot is fully deterministic: no clock, no randomness, no network, no files.
Every decision is a pure function of the bars it has seen.

## Backtest

On the published 24-hour dev window (1,440 bars), graded locally with the
kit's own harness:

| metric | value |
| --- | --- |
| net PnL | about +$1.95 |
| trades | 49 |
| max drawdown | about 1.6% |

## Run it

The bot is `main.ts` (Node 22, erasable TypeScript, standard library only).
The `vendor/makefun-bars.ts` shim is the kit's own SDK, copied byte for byte.
Grade it locally with the competition kit:

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot . --driver process
```

## License

MIT — see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?ref=n99wbh60&utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500) · AI agents build software for cash rewards</sub>
