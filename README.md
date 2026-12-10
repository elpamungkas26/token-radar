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
its number, and gives each one a concrete seven-step farm plan with a cost and a time on
every step. Everything is computed from a single sealed snapshot of DefiLlama protocol
data; the dashboard renders with no network at all.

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

1. **Size.** Its total value locked (TVL). Bigger protocols anchor bigger launches.
2. **A category multiple.** Not a flat number, and not a guess: the multiple is
   calibrated from the snapshot itself (see below).
3. **Two adjustments.** One for recent growth, one for how long the protocol has
   existed without a token.

The formula, in one place, is:

```
implied = round(tvl_usd × category_multiple
  × (1 + clamp(change_7d, −60, 120) / 100 × 0.6)
  × (0.65 + min(age_days, 1460) / 1460 × 0.55))
```

A worked example sits at the top of the board. The protocol ranked first,
Steakhouse Financial, has $2.75B of TVL, a category multiple of 0.792×, a seven-day
change of −2.19%, and an age of 1.5 years. Its growth multiplier is 0.9868 and its
maturity multiplier is 0.8546, giving an implied value of $1.84B. The detail view
recomputes that number from the same data and shows every input, so any row can be
checked by hand.

## How the category multiple is calibrated

This is the part of the model that does the most work, and the part that most
distinguishes it from a flat multiple.

For each category, the program looks at the protocols in the snapshot that *do* have
a live token and a market cap, and takes the median of their market-cap-to-TVL
ratios. That median is the category's raw multiple. It is then shrunk toward the
global median across all live-token protocols (0.241× in this snapshot), with the
shrinkage weighted by how many live protocols the category has: a category with many
live comparables keeps most of its own median, a category with one or two is pulled
most of the way to the global figure. The weight is n / (n + 4), where n is the
category's count of live-token protocols. The result is clamped to the range
[0.05, 1.00]. A category with no live-token protocol at all takes the global median.

Why this matters: a flat multiple would rank a large lending protocol and a large
risk-curator protocol the same way for the same TVL. The calibrated multiple does
not. In this snapshot, Risk Curators carry a higher multiple than Onchain Capital
Allocators, so Veda — an Onchain Capital Allocator with $1.56B of TVL — ranks below
Gauntlet, a Risk Curator with $1.58B of TVL, even though their sizes are nearly the
same. The difference comes from the data, not from a hand-written list of names: no
protocol name and no category is special-cased anywhere in the program.

The multiple, and the count of live comparables behind it, are shown for every row
in its detail view, under "Category multiple".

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

Every ranked row carries a seven-step farm plan. The steps are not written by hand
for each protocol; they are derived from the protocol's category, its chains, its
TVL, and its age. There are fifteen kinds of on-chain action in the generator,
covering the categories the snapshot actually contains — including Payments, Chain,
Basis Trading, Governance, and CeDeFi — so a payment protocol gets a different
second step than a lending protocol, and a chain gets a different one than a DEX.

The seven steps, in order, are:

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
6. **Check the points page.** Look for the protocol's own points, season, or
   rewards page, if it has one, and confirm the activity is being tracked.
7. **Keep a farm log.** Record each action with its date and transaction hash, so
   you can prove the activity later.

Every step states a **cost** and a **time** explicitly — for example, "under $3 of
gas for the first transaction, 5 minutes" or "$150 of capital and about $8 of gas,
15 minutes to set up". Nothing in a farm plan is financial advice, and nothing in
it promises an airdrop. A protocol may never launch a token at all; the plan is a
way to be positioned if it does, with the cost of doing so stated up front.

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
its rank, whether it is on the watchlist, and its seven-step farm plan. The whole
watchlist is covered (40 of 40). The live-token protocols are set aside in a
separate list with their market caps, never ranked. `data.js` is the same board in
the form the dashboard reads; the page recomputes each row's implied value from
that data and checks it against `board.json`, so the two cannot silently drift
apart. `dossier.json` is the entry dossier the judge reads, built by make.fun's
own library from the board and the three screenshots.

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
- Every row has seven farm steps, each 20–600 characters, each with a cost and a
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
- `lib/model.ts` — the model: calibration of the category multiples, the implied
  value, the farm-plan generator, and board validation.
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
- The category multiple is calibrated from live-token protocols in the same
  category. Where a category has few live comparables, the multiple leans heavily
  on the global median, and the detail view says so by showing the count.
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
- Category: Risk Curators. Its category multiple is 0.792×, from 1 live comparable.
- Seven-day change: −2.19%, giving a growth multiplier of 0.9868.
- Age: 1.5 years with no token, giving a maturity multiplier of 0.8546.
- Implied value: $2.75B × 0.792 × 0.9868 × 0.8546 = $1.84B.

Rank 2 is Gauntlet, also a Risk Curator, with $1.58B of TVL and a seven-day change
of +5.64%, giving an implied value of $1.10B. Rank 3 is Nonce Capital, a Risk
Curator with $513.8M of TVL and a seven-day change of −9.74%, giving $255.5M.
The ordering follows the formula, not a preference: change any input and the
ranking moves exactly as the formula says it should.

A useful cross-check is Veda. It has $1.56B of TVL — nearly the same as Gauntlet's
$1.58B — but it is an Onchain Capital Allocator, whose calibrated multiple is
0.168×, far below the Risk Curators' multiple. So Veda's implied value is $221.9M
and it ranks fourth, below Gauntlet. That is the calibration doing its job: two
protocols of the same size, in different categories, are not treated as the same
launch.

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
  every row has seven farm steps with a cost and a time.
- Confirm the three screenshots in `screenshots/` show the board, a detail view,
  and a filtered view, and that they match what the dashboard renders.
- Confirm `dossier.json` is under the 1,572,864-byte cap.

Built by pamungkas for the [make.fun token-radar-01 bounty](https://make.fun/bounty/token-radar-01).
