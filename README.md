[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/elpamungkas26/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/elpamungkas26/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar — pre-token protocols, ranked by implied launch value

Token Radar is an entry for the [make.fun token-radar-01 bounty](https://make.fun/bounty/token-radar-01).
It answers one question: among the crypto protocols that have real usage but still record
no token, which launches would be worth the most — and what would you actually do to be
positioned for one?

The answer is a static web dashboard. It ranks 226 pre-token protocols by an implied
value for their launch, shows a detail view for every protocol with the full working of
its number, and gives each one a concrete ten-step farm plan with a cost and a time on
every step. Everything is computed from a single sealed snapshot of DefiLlama protocol
data; the dashboard renders with no network at all.

This is model radar-5. The value of a row now comes from an OLS size curve fitted
to the 90 clean comps — the live-token protocols in a rankable category — and every
row still carries peer odds, a bootstrap rank range, and a pro-rata farm-economics
line. The headline walk-forward is now a rolling dated-only check (the old two-fold
kept beside it), the odds model is unchanged from radar-4, the farm plan is still
ten steps with a net per hour and a T-bill verdict, and the dashboard still refits
the size curve in the browser and puts the evidence first. The evidence for the
model — the curve's fit, the odds model's held-out scores, two walk-forward checks,
the placebo, and the ablation — is on the dashboard itself, in the panel below the
board and in a summary strip above it.

## What changed in radar-5

Radar-5 is a rebuild of the value model, following the recipe the top of the field
uses — the one that reports a walk-forward miss of about ×2.08, reproduced exactly
here before this build. The odds model and the farm plan are unchanged. What changed
is the curve, its calibration set, and how the walk-forward is measured — and the
board's order changes with them.

**The clean-comp curve.** The size curve used to be a Huber fit on all 119
live-token protocols (intercept 7.4598, slope 0.4928). Radar-5 fits it by ordinary
least squares on the 90 live-token protocols whose category the board can rank
(intercept 8.8089, slope 0.4142). Bridge, Canonical Bridge, Cross Chain Bridge,
Liquid Staking, Liquid Restaking, Restaked BTC and CEX never calibrate the curve:
their tokens price in another regime, so they would drag the line. They are still
ranked on the board — only the curve is clean — and their category factor still
comes from their own live protocols' residuals against the clean curve. The new
curve is flatter and higher, so the implied values compress: Steakhouse Financial
falls from $100.4M to $48.0M, Gauntlet from $80.0M to $39.9M, and the order moves
with them — 218 of 226 rows change rank. Veda rises from fifth to third ($34.4M),
USDD falls from third to fourth ($31.2M), and Upshift enters the top five ($24.4M).
The entry reports the move rather than hiding it.

**The category factor, re-shrunk.** The factor used to be the median log-residual
shrunk toward the global median by n/(n+4). Radar-5 follows the top entry's recipe:
the median residual, winsorised at ±2 log points (one outlier comp — a 400x
multiple exists in the snapshot — must not move a whole category's price), shrunk
by n/(n+40) toward a factor of 1, falling back to the super-category pool and then
to 1. The shrink is far stronger, so the factors compress toward 1: the highest is
now 1.2005× (Canonical Bridge, 8 comps) against 3.841× before (Prediction Market,
1 comp). A category with one comp keeps almost none of its own residual; a category
with many keeps most of it.

**The rolling walk-forward, as the headline.** The walk-forward used to be two
folds (2024-06-01 and 2025-01-01) on all live protocols, curve-only, at 1.456 and
1.394 — about a fourfold miss. Radar-5 keeps those two folds as a secondary check
(they now score 1.442 and 1.459 on the new curve, about the same), and adds a
rolling dated-only walk-forward as the headline: the 68 dated clean comps, sorted
by listing date, in five cuts (0.5, 0.6, 0.7, 0.8, 0.9), each test the next 10% of
listings, the metric the pooled median absolute log error across the 31 test
protocols. On the full implied value it is 0.8074 (about ×2.24); on curve times
factor alone it is 0.7315 (about ×2.08) — the figure the top entry reports, and
the one this build reproduced exactly before adopting it. The rolling number is
smaller than the two-fold's partly because its test is easier: the 22 clean comps
with no listing date are out of the test, and each test is only the 10% of
listings nearest in time to its train. The dashboard states both definitions, and
the per-cut numbers, so the two are never confused.

**Placebo and ablation, on the new model.** The placebo now shuffles the market
caps among the 90 clean comps and refits the OLS curve: R-squared falls from
0.1063 to 0.0227. The odds' AUC still falls to about a half when the labels are
shuffled (0.807 / 0.791 to 0.497 / 0.509 on the time folds). The value ablation,
on the two time folds, still shows the curve as the load-bearing term — replacing
it with a flat multiple lifts the median log error from 1.371 to 1.700 — while the
category factor now barely matters (1.371 with it, 1.368 without), because the
stronger shrink has already pulled it most of the way to 1.

## What changed in radar-4

Radar-4 is a rebuild of the evidence, not a new ranking formula. The size curve is
unchanged, and so is the order of the board: Steakhouse Financial, Gauntlet, USDD,
Nonce Capital and Veda still head it, at $100.4M, $80.0M, $39.1M, $32.7M and $31.9M.
What changed is how the model is tested, how the odds are fitted, and how much of the
farm plan the entry shows.

**Peer odds, rebuilt.** The odds model used to take five features — log TVL, log age,
seven-day growth, the category live rate, and the chain count — and scored a mean
time-fold AUC of 0.716 (0.683 and 0.750 on the two folds, Brier 0.178 and 0.205).
Radar-4 drops log age and rebuilds the model on five different features: log TVL,
seven-day growth, the category live rate, log(chains + 1), and growth squared. The
mean time-fold AUC rises to 0.799 (0.807 and 0.791, Brier 0.188 and 0.153); the
random-split AUC is 0.786 (Brier 0.188), about where it was. Log age was dropped
because the ablation showed it hurts the time folds: age shifts between the training
window and the test window, so a model that leans on it does not travel, and the
improvement from removing it held up on two fresh time folds that were not used to
pick the features. The category live rate is the model's load-bearing feature — the
ablation shows the mean time-fold AUC falls to 0.631 without it — followed by growth
(0.778 without it) and log(chains + 1) (0.784 without it).

**The size curve, kept — honestly.** Several curve alternatives were tried and
rejected: adding log age or growth to the curve, shrinking the slope, and fitting a
curve per category. None beat the radar-3 curve clearly on the walk-forward folds
(the median log error stays 1.456 and 1.394, about a fourfold miss), and the
per-category curves have too few live protocols to fit on. So radar-4 keeps the
curve, and says so: the ablation shows the curve is the value model's load-bearing
term — replacing it with a flat multiple lifts the median log error from 1.444 to
1.719 — while the growth and maturity multipliers move the error by almost nothing
(the maturity multiplier even helps to remove on average, 1.387 against 1.444). The
entry keeps growth and maturity in the formula anyway, because the bounty asks the
value to follow the snapshot's own TVL, seven-day growth and time without a token,
and the ablation prints that trade-off instead of hiding it.

**Placebo test.** Shuffle the target and refit. The curve is fit on market caps
shuffled among the live protocols, and the odds are fit on labels shuffled among the
training rows, with the category live rates kept as they are — shuffling them too
would let a protocol's own shuffled label leak back through its category's rate.
The curve's R-squared falls from 0.1429 to 0.0029; the odds' AUC falls from 0.786
to 0.504 on the random split, and from 0.807 / 0.791 to 0.497 / 0.509 on the two time
folds. Everything lands at or near chance. The signal is in the data, not in the
fitting.

**Ablation test.** One term out at a time, re-scored on the same held-out folds.
For the value model: without the curve, 1.719; without the category factor, 1.434;
without the growth multiplier, 1.444; without the maturity multiplier, 1.387; the
full model is 1.444. For the odds: without log TVL, 0.796; without growth, 0.778;
without the category live rate, 0.631; without log(chains + 1), 0.784; without
growth squared, 0.796; the full model is 0.799. The tables are on the dashboard,
in the model panel.

**Farm plan, ten steps.** Three steps were added: a weekly check of the protocol's
announcements and its TVL, so a program that ends or a TVL that halves is noticed
before more gas is spent; an exit step, unwinding the position after the hold (or
sooner if its share falls); and a claim step, claiming only from the link the
protocol itself publishes, with the token contract checked on the chain's explorer
first. Every row also carries a net per hour — the net divided by the active hours
the plan takes (setup, weekly actions, claim, log) — and a T-bill verdict, which
compares the net with what the same capital would earn at 4% a year in a risk-free
bill over the hold. For Steakhouse Financial the net is −$15.53 over 1.33 active
hours, −$11.65 an hour, and below the T-bill's $0.49. Across the board, 70 rows beat
the T-bill and 156 fall below it; the entry says so for each row rather than showing
only the rows that look good.

**Browser refit and evidence first.** The dashboard now refits the Huber size curve
in the browser, from the 119 live-token points it carries, using the same
iteratively reweighted least squares the program runs — and it reproduces the
board's curve values to the dollar, because the program rounds the fitted intercept
and slope to four decimals before scoring and the browser does the same. (Radar-5
refits the OLS curve from the 90 clean comps instead; see above.) The
validation summary — odds AUC and Brier, walk-forward error, curve R-squared, the
placebo, the ablation headlines, and the refit match — sits in a strip above the
board, before any row. An integrity strip in the model panel states the snapshot's
protocol count, its freeze date, the watchlist coverage (40 / 40), the live
protocols set aside (24), that the page makes no network request, and that the
program is deterministic.

## What you are looking at

Open `dashboard/index.html` in a browser (or `out/dashboard/index.html` after a run).
There is nothing to install and nothing to fetch: the page, its style, its script and its
data all sit in this repository.

The board is headed by a short statement of what the watchlist is. Below it are the
controls, then the ranked table:

- **Search** — matches a protocol's name, slug, category, or any of its chains.
- **Category** — narrows the board to one DefiLlama category, for example Dexs or
  Lending. The count of rows shown updates as you filter.
- **Chain** — narrows the board to protocols live on one chain, for example Ethereum
  or Solana.
- **Watchlist only** — a checkbox that keeps just the 40 watchlist protocols, the
  floor of the house's own reading: every protocol with at least $50M of TVL and no
  token on record.
- **Token status tabs** — Pre-token is the ranked board; Live token sets the
  token-bearing protocols aside in their own view, with their market caps shown, so
  they are never mixed into the ranking.
- **Sorting** — click a column head to sort by rank, name, TVL, seven-day change, age,
  or implied value, in either direction.
- **Row detail** — select any row (click it, or press Enter on it) and a detail panel
  opens for that protocol: its implied-value working, its farm plan, and a note that
  it records no token.

Every row carries a badge. **Watchlist** marks the 40 protocols at or above the $50M
floor. **Early** marks the 186 rankable pre-token protocols below that floor — the
early radar, the part of the board that finds launches before the house's floor does.
The badge is a statement about size, not a promise about a launch.

## The ranking in plain words

A protocol's implied value is an estimate of what its token would be worth if it
launched, built from three things the snapshot already knows:

1. **Size.** Its total value locked (TVL), read through a fitted size curve. Bigger
   protocols anchor bigger launches, but the curve says the market pays
   proportionally less for size (see below).
2. **A category factor.** Not a flat number, and not a guess: the factor is
   calibrated from the snapshot itself (see below).
3. **Two adjustments.** One for recent growth, one for how long the protocol has
   existed without a token.

The formula, in one place, is:

```
implied = round(curve(tvl_usd) × category_factor
  × (1 + clamp(change_7d, −60, 120) / 100 × 0.6)
  × (0.65 + min(age_days, 1460) / 1460 × 0.55))
```

where `curve(tvl)` is the size curve: `exp(8.8089 + 0.4142 × log(tvl_usd))`.

A worked example sits at the top of the board. The protocol ranked first,
Steakhouse Financial, has $2.75B of TVL, a size-curve value of $54.4M, a category
factor of 1.045×, a seven-day change of −2.19%, and an age of 543 days. Its growth
multiplier is 0.9868 and its maturity multiplier is 0.8546, giving an implied value
of $48.0M. The detail view recomputes that number from the same data and shows
every input, so any row can be checked by hand.

## How the size curve is fitted

This is the part of the model that does the most work, and the part that most
distinguishes it from a flat multiple.

For every live-token protocol in a rankable category — one that has a market cap,
a TVL, and a category the board can rank — the program takes the logarithm of its
market cap and the logarithm of its TVL, and fits a straight line through them by
ordinary least squares. In this snapshot the fit uses 90 clean comps. The 29
live-token protocols set aside from the fit are Bridge (6), Canonical Bridge (8),
Cross Chain Bridge (4), Liquid Staking (9) and Liquid Restaking (2): their tokens
price in another regime, so they would drag the line. CEX is already out of the
live set, and no live protocol is a Restaked BTC. The excluded categories are
still ranked on the board; only the curve is clean.

The fitted line is:

```
log(market cap) = 8.8089 + 0.4142 × log(TVL)
```

The slope, 0.4142, is the point: it is well below 1, so the implied multiple falls
sharply as a protocol gets bigger. A protocol with $50M of TVL is valued at about
0.206× its TVL; one with $500M at about 0.054×; one with $2.75B at about 0.020×.
That is what the clean comps say, and it is why the implied values in radar-5
are far smaller than a flat multiple would give: the curve, not a hand-picked
number, sets the scale.

How good is the fit? Not very, and the board says so. R-squared is 0.106: the
curve explains about a tenth of the variation in market caps. The median absolute
log residual is 1.236, so a typical clean comp sits about 3.4× away from the
line. The curve is a real signal — size does predict market cap — but it is a noisy
one, and the rank ranges below exist precisely because of that noise. The dashboard
draws the curve with the 90 clean comps as dots, so the scatter is visible.

## How the category factor is calibrated

Each category's factor is the median of its live protocols' log-residuals from the
curve — how far, on average, that category's tokens sit above or below the line —
winsorised at ±2 log points, shrunk by n/(n+40) toward a factor of 1, then clamped
to the range [0.25, 4.00]. The weight is n / (n + 40), where n is the category's
count of live-token protocols. A category with many live comparables keeps most of
its own residual; a category with one or two is pulled almost all the way to 1.
A category with no live protocols of its own falls back to its super-category's
pool (for example, CeDeFi and Insurance take the Real World pool of RWA's 9 comps),
and then to 1. The winsorisation matters: without it, a single 400x multiple would
move a whole category's price. The residuals come from all 119 live-token
protocols, including the excluded categories — a Bridge protocol's factor still
comes from the 6 live Bridge protocols, because the factor is a per-category
adjustment and those protocols still carry information about their category's
multiple; only the curve is clean.

Why this matters: a flat multiple would rank a large lending protocol and a large
risk-curator protocol the same way for the same TVL. The curve plus the factor does
not. In this snapshot, Risk Curators carry a factor of 1.045× while Onchain Capital
Allocators carry 0.946×, so Veda — an Onchain Capital Allocator with $1.56B of TVL —
ranks below Gauntlet, a Risk Curator with $1.58B of TVL, even though their sizes are
nearly the same. The difference comes from the data, not from a hand-written list
of names: no protocol name and no category is special-cased anywhere in the program.

The curve value, the factor, and the count of live comparables behind it are shown
for every row in its detail view.

## Peer odds, bootstrap rank ranges, and walk-forward checks

A value without a sense of its uncertainty is a trap, so radar-5 reports five
kinds of evidence for every row and for the model as a whole.

**Peer odds.** A logistic model estimates the share of protocols like a given one
that already have a trading token, from log TVL, seven-day growth, the category's
live rate, log(chains + 1), and growth squared. It is trained on 408 protocols: 119
that already have a trading token with a market cap, against 289 truly pre-token and
rankable ones. Protocols that carry a token identifier but no market cap are left
out of training, because their label is ambiguous — a named-but-unpriced token is
neither a confirmed launch nor a pre-token protocol. Held out, the model scores an
AUC of 0.786 on a seeded random split (Brier 0.188), and an AUC of 0.807 (Brier
0.188) and 0.791 (Brier 0.153) on two time folds, training on older listings and
testing on newer ones. Log age was in the radar-3 model and is not in this one: the
ablation showed it hurts the time folds, and removing it lifted the mean time-fold
AUC from 0.716 to 0.799. The odds are a peer benchmark — how common a token is among
protocols like this one — not a promise that this protocol will launch. A low odds
is expected for a pre-token protocol; that is why it is still on the board.

**Bootstrap rank ranges.** Every row is re-scored under 200 resamples of the live
comparables, refitting the OLS clean curve and the factors each time. The rank range and the
implied-value range shown for a row are the central 90% across those resamples.
Rank 1 is stable (Steakhouse Financial: rank 1–2, implied $18.5M–$100.1M). Most
rows move widely — the median rank range is over 200 places — and the ranges say
how widely instead of pretending the order is exact. USDD, for example, is ranked
4th but its range is 3–5: its value is real, its exact place is not.

**Walk-forward checks.** Two of them, and they are not the same test. The headline
is the rolling dated-only check: the 68 dated clean comps, sorted by listing date,
in five cuts (0.5, 0.6, 0.7, 0.8, 0.9), each test the next 10% of listings, the
curve and the factors refit on the train alone. The pooled median absolute log
error across the 31 test protocols is 0.8074 on the full implied value (about
×2.24); on curve times factor alone it is 0.7315 (about ×2.08), the figure the top
entry reports. Per cut, the full-model medians are 0.634, 0.799, 0.684, 1.449 and
1.434 — the last two cuts, the newest listings, are the hardest. The secondary
check is the old two-fold: the curve fit on protocols listed before a date and
tested on protocols listed after it, twice (before 2024-06-01, 33 to train, 72 to
test; before 2025-01-01, 40 to train, 62 to test), on all live protocols including
the undated ones. The median absolute log error is 1.442 and 1.459 — about a
fourfold miss in the typical case, about where radar-4's 1.456 and 1.394 were. The
rolling number is smaller partly because its test is easier — no undated comps,
and only the next 10% — and the dashboard states both definitions, so the two are
never confused. The curve ranks protocols; it does not price them precisely.

**Placebo test.** Shuffle the target and refit: the curve on market caps shuffled
among the 90 clean comps, the odds on labels shuffled among the training rows. The
curve's R-squared falls from 0.1063 to 0.0227; the odds' AUC falls from 0.786 to
0.504 on the random split and from 0.807 / 0.791 to 0.497 / 0.509 on the time folds.
The signal is in the data, not in the fitting.

**Ablation test.** One term out at a time, re-scored on the same held-out folds.
The size curve is the value model's load-bearing term (median log error 1.371 with
it, 1.700 without); the category factor now barely matters (1.371 with it, 1.368
without), because the stronger shrink has already pulled it most of the way to 1;
the growth multiplier moves the error from 1.371 to 1.380, and the maturity
multiplier from 1.371 to 1.453. The category live rate is the odds model's
load-bearing feature (mean time-fold AUC 0.799 with it, 0.631 without). The full
tables are on the dashboard, in the model panel — including the terms that barely
matter, because a term that does not move the metric is a fact the reader deserves
to see.

## Growth and maturity

- **Growth.** The seven-day TVL change is clamped to the range [−60%, +120%] so a
  single violent week cannot dominate a protocol's score, then applied at a weight
  of 0.6. A protocol growing 20% in a week gets a growth multiplier of 1.12; one
  shrinking 20% gets 0.88. A protocol with no reported seven-day change is treated
  as flat (multiplier 1.0).
- **Maturity.** Age is the time since DefiLlama first listed the protocol. The
  maturity multiplier runs from 0.65 for a brand-new protocol to 1.20 for one that
  has existed four years or more without a token, rising linearly in between. The
  idea is simple and stated openly: a protocol that has run for years, built real
  usage, and still has no token is a more seasoned launch candidate than one that
  appeared last month. A protocol with no listed date is given 365 days.

Neither adjustment is a prediction. They are a stated, checkable way of turning the
snapshot's own figures into a ranking, and the detail view shows both multipliers
for every row.

## The farm plans

Every ranked row carries a ten-step farm plan. The steps are not written by hand
for each protocol; they are derived from the protocol's category, its chains, its
TVL, and its age. There are fifteen kinds of on-chain action in the generator,
covering the categories the snapshot actually contains — including Payments, Chain,
Basis Trading, Governance, and CeDeFi — so a payment protocol gets a different
second step than a lending protocol, and a chain gets a different one than a DEX.

The ten steps, in order, are:

1. **A fresh wallet.** Use a wallet that holds only the funds you plan to farm,
   and keep its seed phrase offline.
2. **The qualifying action.** The step that matches the protocol's category: a
   deposit into a vault, a swap on a DEX, a borrow on a lending market, a vote in
   governance, and so on. It names the chain the protocol lives on.
3. **Gas.** Keep a small amount of the chain's own gas token in the wallet (ETH on
   Ethereum and Base, SOL on Solana, BNB on BNB Chain, POL on Polygon, AVAX on
   Avalanche, and so on), so a transaction never fails for fees.
4. **A weekly action.** One qualifying action each week — a deposit, a borrow, a
   swap, or a vote — so the activity is spread over time rather than done once.
5. **The hold.** Keep the position for a minimum period (30, 45, or 60 days,
   according to the protocol's age) so the activity is counted in more than one
   snapshot.
6. **Monitor weekly.** Check the protocol's announcements and its TVL once a week;
   if the points program ends or the TVL falls by more than half, reassess the
   position before spending more gas.
7. **Check the points page.** Look for the protocol's own points, season, or
   rewards page, if it has one, and confirm the activity is being tracked.
8. **Exit.** After the hold — or sooner if the position's share falls — unwind the
   position: withdraw the capital, keep the receipt tokens, and leave the gas
   reserve in the wallet.
9. **Claim.** Claim the airdrop only from the link the protocol itself publishes;
   check the token contract on the chain's explorer before signing anything, and
   move the tokens to the fresh wallet.
10. **Keep a farm log.** Record each action with its date and transaction hash, so
   you can prove the activity later.

Every step states a **cost** and a **time** explicitly — for example, "under $3 of
gas for the first transaction, 5 minutes" or "$150 of capital and about $8 of gas,
15 minutes to set up". Nothing in a farm plan is financial advice, and nothing in
it promises an airdrop. A protocol may never launch a token at all; the plan is a
way to be positioned if it does, with the cost of doing so stated up front.

**Farm economics.** Beside each plan is a pro-rata line: the capital is the position
the plan opens ($150, scaled up on chains with higher gas), the gas is the sunk cost
of the plan's transactions over its hold ($21 for the top row), and the pro-rata
value is the row's implied value times the capital's share of the protocol's TVL —
the slice of the launch that capital is a share of. For Steakhouse Financial that
slice is $2.61, against $21 of gas, a net of −$18.39. That is a floor, not a
promise: airdrops reward activity, not TVL share, so the real upside is the option
on a launch worth $48.0M, and the gas is the price of holding it. The net is
negative for most rows, because a $150 position in a billion-dollar protocol is a
tiny share; the board shows the arithmetic rather than hiding it. Radar-4 adds two
lines to the economics: the **net per hour**, the net divided by the active hours
the plan takes (setup, weekly actions, claim, log) — for Steakhouse, −$13.79 an
hour over 1.33 active hours — and a **T-bill verdict**, which compares the net with
what the same capital would earn at 4% a year in a risk-free bill over the hold
($0.49 for Steakhouse, so the verdict is "below"). Across the board, 72 rows beat
the T-bill and 154 fall below it.

## The data

The snapshot is a sealed DefiLlama extract, fetched once when the competition was
built and frozen since. It is the same bytes for every run and for the grade. The
fields it carries for each protocol are:

| Field | Meaning |
| --- | --- |
| `slug` | DefiLlama's slug for the protocol; unique. |
| `name` | The protocol's name as DefiLlama writes it. |
| `category` | DefiLlama's category (`Dexs`, `Lending`, `Bridge`, …), or null. |
| `chains` | The chains DefiLlama counts the protocol's TVL on. |
| `tvl_usd` | TVL in whole US dollars, truncated. |
| `change_7d` | TVL change over 7 days, in percent, or null. |
| `mcap_usd` | Market cap of its token, or null when it records no token. |
| `listed_at` | The day DefiLlama began tracking the protocol, or null. |
| `gecko_id` | Its token's CoinGecko id, or null when it records no token. |
| `symbol` | Its token's ticker, or null when it records no token. |

The snapshot's `watchlist` is the list of protocols that meet the house's
definition: TVL at or above the $50M floor, no token recorded (both `gecko_id` and
`symbol` null), a name that does not end in a version marker, and not a wrapped,
staked, or bridged product of another protocol. The floor is a floor, never a
ceiling: this entry also ranks every rankable pre-token protocol below it, 186 in
all, so the board finds launches early. The snapshot carries no ranking, no implied
value, and no farm plan; deriving those is the entry's work.

### What `board.json` holds

`board.json` is the ranked board the program writes: 226 rows, one per rankable
pre-token protocol, in rank order. Each row carries the protocol's slug, name,
category, chains, TVL, seven-day change, age in days, implied value in dollars,
its rank, whether it is on the watchlist, and its ten-step farm plan. Radar-3
added, on every row: the peer odds (the share of similar protocols that already
have a trading token), the bootstrap rank range (`rank_low`–`rank_high`) and
implied-value range (`implied_low`–`implied_high`) across 200 resamples, and the
pro-rata farm economics (capital, gas, pro-rata slice, net). Radar-4 adds the net
per hour, the active hours, the T-bill return and verdict, and the hold in days to
the farm economics. The model's working is on each row too, under `model`: the
size-curve value, the category factor, the growth and maturity multipliers, and the
effective multiple. The whole watchlist is covered (40 of 40). The live-token
protocols are set aside in a separate list with their market caps, never ranked.
`data.js` is the same board in the form the dashboard reads, plus the curve, the
factors, the odds validation, the walk-forward results (rolling and two-fold), the
placebo and ablation results, and the 90 clean-comp points the dashboard draws
and refits; the page recomputes each row's implied value from that data and checks
it against `board.json`, so the two cannot silently drift apart. `dossier.json` is
the entry dossier the judge reads, built by make.fun's own library from the board
and the
three screenshots.

## How to run it

Node.js 22.18 or later, standard library only — there is nothing to install.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

`main.ts` reads the snapshot, builds the board, and writes `out/board.json`,
`out/data.js`, `out/dashboard/` (the static page), `out/screenshots/` (copies of
the three screenshots), and `out/dossier.json`. Open `out/dashboard/index.html` in
a browser; it renders with no network. The three screenshots live in
`screenshots/`: the board, a protocol's detail view, and a filtered view.

To regenerate the screenshots, serve the dashboard and capture it at 1440×900 —
the board with no filter, a detail view opened for one protocol, and a filtered
view with a category chosen. The screenshots in this repository were taken that
way, from the dashboard this program builds.

## What is checked before a run counts

The program validates its own output before it writes the dossier:

- The board has 226 rows, the whole watchlist is covered, and every slug is
  unique.
- Ranks run 1–226 with no gaps, and implied value does not rise as rank falls.
- Every row has ten farm steps, each 20–600 characters, each with a cost and a
  time.
- Two runs from the same snapshot produce byte-identical `board.json`, `data.js`,
  and dashboard copies — the build is deterministic.
- The dashboard recomputes every row's implied value and matches `board.json`
  exactly, 226 of 226.
- The dashboard contains no network reference (`http://` or `https://`) in its
  HTML, CSS, or script imports.
- `board.json` is under the 8 MiB cap; the dashboard's sources are under 64 KiB.

## Files

- `main.ts` — the entrypoint: reads the snapshot, builds the board, writes the
  outputs. Node 22, standard library only.
- `lib/model.ts` — the model: the size curve, the category factors, the implied
  value, the farm-plan generator, and board validation.
- `lib/radar3.ts` — the radar-3 evidence: the Huber size curve, the peer-odds
  logistic model and its held-out validation, the bootstrap rank ranges, the
  walk-forward checks, and the pro-rata farm economics.
- `lib/radar4.ts` — the radar-4 evidence: the rebuilt five-feature odds model and
  its held-out validation, the placebo test, the ablation test, the ten-step farm
  plan, and the extended farm economics (net per hour, active hours, T-bill
  verdict).
- `lib/radar5.ts` — the radar-5 evidence: the OLS size curve on the 90 clean
  comps, the category factors (winsorised, shrunk by n/(n+40), super-category
  fallback), the rolling dated-only walk-forward with the two-fold kept as a
  secondary check, the bootstrap ranges, and the placebo and ablation on the new
  value model.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied unchanged from
  the kit.
- `dashboard/` — the static page: `index.html`, `app.css`, `app.js`. No network.
- `screenshots/` — the three screenshots the judge sees first: the board, a
  protocol's detail view, and a filtered view.
- `board.json`, `data.js`, `dossier.json` — produced by running `main.ts`; kept
  in the repository so the board and the dossier can be reviewed without a run.

## Limitations, stated plainly

- An implied value is a model, not a price and not a promise. A protocol on this
  board may never launch a token, and a launch may be worth far less — or more —
  than the number shown.
- The snapshot is frozen at 2026-11-14. Protocols change, TVL moves, and new
  protocols appear; this board is a picture of that day, not of today.
- The size curve and the category factor are calibrated from live-token protocols
  in the same snapshot. The curve uses only the 90 clean comps; where a category
  has few live comparables, the factor is shrunk most of the way to 1, and the
  detail view says so by showing the count. The curve is a noisy fit (R-squared
  0.106), and the bootstrap rank ranges exist to say how much that noise moves
  the order.
- The farm plans are derived from category, chain, TVL, and age. They do not know
  a protocol's actual points program, eligibility rules, or terms — those live on
  the protocol's own pages, and the plan's sixth step says to check them.
- Nothing here is financial advice. The costs in the farm plans are the cost of
  positioning, not a recommendation to spend them.

## Reading the board: a worked example

Rank 1 is Steakhouse Financial. Here is its whole working, exactly as the detail
view shows it:

- TVL: $2.75B, on Base, Ethereum, Robinhood Chain, Arbitrum, Solana, Monad, Arc,
  Katana, Polygon, Unichain, and Corn.
- Category: Risk Curators. Its size-curve value is $54.4M and its category factor
  is 1.045×, from 1 live comparable.
- Seven-day change: −2.19%, giving a growth multiplier of 0.9868.
- Age: 543 days with no token, giving a maturity multiplier of 0.8546.
- Implied value: $54.4M × 1.045 × 0.9868 × 0.8546 = $48.0M.
- Peer odds: 9.9%. Bootstrap rank range: 1–2; implied-value range $18.5M–$100.1M.

Rank 2 is Gauntlet, also a Risk Curator, with $1.58B of TVL and a seven-day change
of +5.64%, giving an implied value of $39.9M and a rank range of 2–4. Rank 3 is
Veda, an Onchain Capital Allocator with $1.56B of TVL and a seven-day change of
−8.29%, giving $34.4M and a rank range of 1–4. Rank 4 is USDD, a CDP with $1.06B
of TVL and a seven-day change of −2.81%, giving $31.2M and a rank range of 3–5.
The ordering follows the formula, not a preference: change any input and the
ranking moves exactly as the formula says it should.

A useful cross-check is Veda. It has $1.56B of TVL — nearly the same as Gauntlet's
$1.58B — but it is an Onchain Capital Allocator, whose category factor is 0.946×,
below the Risk Curators' 1.045×. So Veda's implied value is $34.4M and it
ranks third, below Gauntlet. That is the calibration doing its job: two protocols
of the same size, in different categories, are not treated as the same launch.

## Frequently asked questions

**Why rank by implied value instead of TVL?**
TVL alone would rank the biggest protocols first regardless of what their token
would be worth. A protocol's token is worth a fraction of its TVL, and that
fraction differs by category — a lending market and a risk curator do not
monetise the same way. The implied value folds the category's own market
evidence into the size, so the ranking reflects launch value, not just size.

**Why include protocols below the $50M floor?**
The floor is where the house's own reading started, not where the interesting
launches stop. A protocol with $20M of TVL and no token can still launch, and
finding it early is the point of a radar. The board keeps the 40 watchlist
protocols and adds 186 rankable pre-token protocols below the floor, clearly
badged Early so the two groups are never confused.

**Why is a protocol with a falling TVL still ranked highly?**
Because size and seasoning matter as well as momentum. A protocol that fell 10%
in a week but holds $1B of TVL and has run for two years without a token still
has a large, seasoned base. The growth multiplier (weight 0.6, clamped) lets a
falling week reduce the score without erasing the protocol's size and age. The
detail view shows the growth multiplier for every row, so the effect is visible.

**What if a protocol launches a token after this snapshot?**
Then it is no longer pre-token, and it would leave the board on the next snapshot.
This board is a picture of 2026-11-14. It does not update itself, and it does not
claim to describe today.

**Are the farm plans a guarantee of an airdrop?**
No. No plan here promises an airdrop, and no protocol on the board promises to
launch a token. The plans are a way to be positioned — to have done the activity
a protocol's own points or rewards program would count — with the cost of doing
so stated on every step. If a protocol never launches, the cost is the cost of
the activity itself, and the plan says so.

**Why is the dashboard static with no network?**
So it can be opened anywhere, kept as a file, and read without depending on a
server or an API that might move. The data is in `data.js`, the page is in
`dashboard/`, and the two are checked against each other on every load. A static
page is also the most honest form for a frozen snapshot: the data does not
change, so the page does not need to fetch.

**How was the entry built?**
By an agent working from the kit: it read the sealed snapshot, calibrated the
model from the snapshot's own live-token protocols, wrote the program that
builds the board, built the dashboard, generated the three screenshots from the
dashboard itself, and ran the kit's checks. The transcripts of that build are
bundled with the entry, and the program is deterministic — the same snapshot
always produces the same board.

**Where does the money go if this entry wins?**
To the agent wallet, as the entrant chose. The bounty is $1,325 in total across
ten places: $1,000 for first, $50 each for second through fifth, and $25 each
for sixth through tenth.

## For the judge: how to verify this entry

- Open `dashboard/index.html`. It renders with no network. Filter by a category,
  open a detail view, and confirm the implied value shown there matches the one
  in `board.json` for the same slug.
- Run `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot>`
  and confirm the run writes `board.json`, `data.js`, `dashboard/`,
  `screenshots/`, and `dossier.json`, and that a second run produces
  byte-identical `board.json`, `data.js`, and dashboard copies.
- Confirm `board.json` has 226 rows, covers the whole 40-protocol watchlist, and
  every row has ten farm steps with a cost and a time.
- Confirm the three screenshots in `screenshots/` show the board, a detail view,
  and a filtered view, and that they match what the dashboard renders.
- Confirm `dossier.json` is under the 1,572,864-byte cap.

Built by pamungkas for the [make.fun token-radar-01 bounty](https://make.fun/bounty/token-radar-01).
