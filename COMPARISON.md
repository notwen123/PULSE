# How AfterBell differs

Every project below is real and good at what it does. This note says plainly where PULSE/AfterBell overlaps and where it doesn't. Descriptions come from each project's own DoraHacks page (read 29 Nov 2026).

| Project | What it answers | Overlap with AfterBell | What AfterBell adds |
|---|---|---|---|
| **Investor Intel** (Round 1, 1st) | Issuer, filings, liquidity and a receipt behind every RWA number | Receipts; issuer context | Time of day: grades closed-market prices against the reopen, and gives a verdict for *this size, right now* |
| **Parity Radar** (Round 1, 3rd) | Which wrapper of the same asset trades cheap, rich or broken | Sibling comparison (our SWITCH WRAPPER) | Compares to the listed share and the session clock, not only wrapper to wrapper; exit depth at your size |
| **Kyrionym** (Round 2) | Is the token you hold really what its name says (unit, unreliable price), from a wallet | Unit detection (our NOT WHAT THE NAME SAYS) | Pre-trade rather than holdings; reopen-graded history; issuer door and legal form |
| **RWA Parity** (Round 2) | Parity spreads, unit clustering, SHA-256 receipts | Receipts; unit outliers | Receipts you can recompute (`/api/evidence` serves the exact hashed response); session-aware verdicts |
| **RWA Watch: Oracle Gap Alerts** (Round 2) | When a DeFi oracle lags tokenised stocks off-hours | Off-hours gap | Aimed at the person trading, at their order size, with the door and the reopen grade |
| **NetMint** (Round 2) | Net creation and redemption per wrapper | Issuer flows | We record whether the door exists and who may use it; NetMint measures whether it was used |

**The combination nobody else ships:** session clock + issuer door + grading at the reopen + a verdict at your order size, with every input on a receipt.
