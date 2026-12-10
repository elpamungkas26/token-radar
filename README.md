# Token Radar

A token launch radar for make.fun's `token-radar-01` bounty: a dashboard that ranks
the protocols that record no token yet by the implied value of their launch, each with
a farm plan. The data is a sealed DefiLlama snapshot; the program reads it and writes
the ranked board, the dashboard's data, and the dossier the judge reads.

## The model (radar-2)

Every row is scored by one function of the snapshot's own figures:

```
implied = round(tvl_usd x category_multiple
  x (1 + clamp(change_7d, -60, 120) / 100 x 0.6)
  x (0.65 + min(age_days, 1460) / 1460 x 0.55))
```

The category multiple is the median market-cap/TVL of the live-token protocols in the
same category, shrunk toward the global median (0.241x) by how many live protocols the
category has, then clamped to [0.05, 1.00]. A category with no live protocol takes the
global median. It is computed from the snapshot at run time: no protocol name and no
category is special-cased by hand. Age is the time since the protocol was first listed;
an unlisted age uses 365 days.

The board covers all 40 watchlist protocols and adds every rankable pre-token protocol
below the $50M floor, 226 rows in all. The live-token protocols are set aside with their
market caps shown, never mixed into the ranking. Each row carries a 7-step farm plan
derived from the protocol's category, chains, TVL and age, with a cost and a time on
every step.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

`main.ts` (Node 22, standard library only) writes `out/board.json`, `out/data.js`,
`out/dashboard/`, `out/screenshots/` and `out/dossier.json`. Open `out/dashboard/`
in a browser; it renders with no network. Three screenshots live in `screenshots/`:
the board, a protocol's detail view, and a filtered view.

## Files

- `main.ts` — the entrypoint: reads the snapshot, builds the board, writes the outputs.
- `lib/model.ts` — the model: calibration, implied value, farm plans, board validation.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied from the kit.
- `dashboard/` — the static page: `index.html`, `app.css`, `app.js`.
- `screenshots/` — the three screenshots the judge sees first.
- `board.json`, `dossier.json` — produced by running `main.ts` (kept in the repo for review).

Built by pamungkas for the make.fun token-radar-01 bounty.
