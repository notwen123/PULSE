# Built for Round 2

PULSE entered Round 1 of Build with CMC (October 2026, [BUIDL #49280](https://dorahacks.io/build/49280)). Round 2 submissions opened on 18 Nov 2026. Every commit below was made after that date; together they are the new CMC integration and product this entry is judged on.

Regenerate this list:

```bash
git log --since=2026-11-18 --reverse --format='- `%h` %ad %s' --date=short
```

## New CoinMarketCap integration

- `/v1/dex/token/pools`: exit depth and pool freshness for the pre-trade check ([`src/lib/api/dex.ts`](../src/lib/api/dex.ts)).
- `/v1/k-line/candles`: closed-market token history for the Reopen Ledger and bell gap ([`src/lib/api/ledger.ts`](../src/lib/api/ledger.ts), [`src/lib/api/bell-gap.ts`](../src/lib/api/bell-gap.ts)).
- `/v2/cryptocurrency/ohlcv/historical`: preferred history source when the plan allows it, with automatic fallback.
- `/v2/cryptocurrency/info` contract addresses, newly used to join tokens to their DEX pools and candles.

## Commits

- `f346db4` 2026-11-29 Fix receipt timing and caching
- `1075bcc` 2026-11-29 Add verifiable evidence endpoint
- `2e20ac9` 2026-11-29 Add US market session clock
- `57b1b38` 2026-11-29 Add listed share reference
- `049d92f` 2026-11-29 Add pre-trade verdict engine
- `d4cc08f` 2026-11-29 Add AfterBell exit check
- `6d2069d` 2026-11-29 Add Reopen Ledger grading
- `cfa5970` 2026-11-29 Add sourced issuer door registry
- `e787d54` 2026-11-29 Add AfterBell MCP server
- `52b8cfb` 2026-11-29 Replace Daily Pulse weekly
- `08a054a` 2026-11-29 Document new CMC endpoints
- `5fa4ddc` 2026-11-29 Add CI with live check
- `6f9ed0c` 2026-11-29 Lead landing with AfterBell
- `6df9a54` 2026-11-29 Document Round 2 AfterBell
- `4ed3785` 2026-11-29 Flag unit-mixed CMC averages
- `72e7540` 2026-11-29 Update test count badge
- `d8dd42d` 2026-11-29 Add Cloudflare Workers deploy
- `7bd2f48` 2026-11-29 Verify DEX pools live
- `c147f93` 2026-11-29 Ignore Workers build output
- `1bdc80c` 2026-11-29 Add DEX candle ledger fallback
- `027ddb8` 2026-11-29 Redesign tokens and Passport
- `633bf91` 2026-11-29 Rebuild landing around AfterBell
- `1051ea9` 2026-11-29 Cut ledger credit usage
- `ea0e4a4` 2026-11-29 Load landing data separately
- `e617cdf` 2026-11-29 Restyle ledger and Pulse pages
- `912053c` 2026-11-29 Fix mobile overflow and chips
- `e204e6d` 2026-11-29 Refresh README screenshots
- `2c1e848` 2026-12-07 Add scheduled snapshot refresh
- `abdc84f` 2026-12-07 Replace dividers with tonal rows
- `1986ad7` 2026-12-07 Add scroll motion and curves
- `7ec23f7` 2026-12-07 Add llms.txt, OpenAPI, SEO metadata
- `0e55cb2` 2026-12-07 Add verify script and evidence
