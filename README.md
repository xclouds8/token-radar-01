# Token Radar v2

[![make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/xclouds8/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/xclouds8/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

The pre-token protocols worth farming first — a token launch radar for the
[make.fun token-radar-01 bounty](https://make.fun/bounty/token-radar-01).

## What it does

`main.ts` reads the sealed DefiLlama snapshot (`/input/snapshot.json`, as of
14 Nov 2026, 758 protocols, 40 on the watchlist) and ranks 200 pre-token
protocols by an implied value — what a token would be worth if the protocol's
record stayed as it is. It never predicts whether or when a token is issued.

## The model (`lib/model.ts`, `radar-v2-catmed`)

v2 keeps the v1 model exactly — same four factors, same calibration, same
board. What changed is the surface, after a mock-judge review of v1: the
board now shows a Farm strategy column (action · gas · horizon) and the
valuation maths inline under each implied value (`TVL × multiple × growth ×
maturity × breadth`), rows carry a WATCHLIST badge only on curated picks
(EARLY FIND on the rest), and the detail drawer shows cost/horizon pills on
the farm-plan card (Est. Capital · Gas · Horizon · 6 steps, all derived from
the plan itself — no APY is shown because the snapshot carries no yield
figure). The search placeholder no longer clips.

```
implied = TVL x category multiple x growth x maturity x breadth
```

- **Category multiple** — the median market-cap / TVL of live-token protocols
  in the same category, computed at run time from the snapshot itself, median
  capped at 3x the global median, shrunk toward the global median (x0.21)
  and clamped to [0.04, 0.80]. No price is typed in by hand; the dashboard
  prints the full calibration table.
- **Growth** — `1 + clamp(7d change, -50, +100) / 100 x 0.6`.
- **Maturity** — `0.70 + 0.30 x min(age, 1460d) / 1460`; no listed date scores 0.85.
- **Breadth** — `1 + 0.02 x min(chains - 1, 5)`.

The board covers all 40 watchlist slugs plus the 160 pre-token protocols
below the $50M floor with the most TVL (wrapped, staked, bridged, versioned
and exchange products excluded). Protocols whose token already trades are kept
apart in the Live view, shown at the market's own market cap.

Every row carries a 6-step farm plan with cost and time per step, derived
from the protocol's own category, chains, TVL and age — no protocol name is
special-cased.

## The dashboard (`dashboard/`)

A dark radar console, no network, no framework: a sortable, filterable board
(search, category, chain, watchlist-only, 5 sort keys), a detail drawer per
protocol with the full model equation (recomputed in the page, so the page and
the board visibly agree) and its farm plan, a live-token view, and a model
page with the calibration table.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
```

Deterministic: two runs write byte-identical output.
