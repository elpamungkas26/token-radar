// Token Radar's model, radar-5: the clean-comp curve and the rolling walk-forward.
//
// What changed, and why, from radar-4:
//
//   value    The size curve is refit on a clean comp set, following the recipe
//            the top of the field uses (reproduced exactly at x2.08 before this
//            build). The curve is now an OLS fit of log(market cap) on log(TVL)
//            — not Huber — on the 90 live-token protocols whose category the
//            board can rank. Bridge, Canonical Bridge, Cross Chain Bridge,
//            Liquid Staking, Liquid Restaking, Restaked BTC and CEX never
//            calibrate the curve: their tokens price in another regime, so they
//            would drag the line. They are still ranked on the board — only the
//            curve is clean — and their category factor still comes from their
//            own live protocols' residuals against the clean curve. The category
//            effect is the median winsorised (±2 log points) residual, shrunk by
//            n/(n+40) toward a factor of 1, falling back to the super-category
//            pool and then to 1. The new curve is flatter (slope 0.4142 against
//            0.4928) and higher (intercept 8.8089 against 7.4598), so the board's
//            implied values move — the order changes, and the entry says how.
//   walkfwd  The headline walk-forward is now a rolling one, dated only: the
//            dated clean comps, sorted by listing date, in five cuts (0.5, 0.6,
//            0.7, 0.8, 0.9), each test the next 10% of listings, the metric the
//            pooled median absolute log error, exponentiated. The old two-fold
//            check (2024-06-01 and 2025-01-01, all live protocols including the
//            undated ones) stays as a secondary check, and both are shown with
//            their definitions, so the two numbers are never confused. The
//            rolling number is smaller partly because its test is easier — no
//            undated protocols, and only the next 10% — and the entry says so.
//   odds     Unchanged (radar-4): the five-feature logistic model, AUC time
//            folds 0.807 / 0.791. Farm plan unchanged: ten steps, net per hour,
//            T-bill verdict.
//
// Everything here is deterministic: fixed iterations, no randomness except the
// seeded bootstrap and the seeded placebo shuffle. The same snapshot always
// yields the same board, the same odds and the same evidence.

import type { ModelConstants, Snapshot, SnapshotProtocol } from './model.ts';
import { ageDays, isPreToken, MODEL } from './model.ts';
import {
  fitLive,
  impliedValue3,
  type BootstrapRange,
  type CategoryFactor,
  type SizeCurve,
  type WalkForwardFold,
} from './radar3.ts';
import {
  ablationTest,
  evaluateOdds4,
  fitOdds4,
  oddsOf4,
  placeboTest,
  type AblationResult,
  type AblationRow,
  type PlaceboResult,
} from './radar4.ts';

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A percentile of a sorted list, by linear interpolation. */
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const pos = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** mulberry32: a small seeded generator, so the bootstrap is the same every run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seeded Fisher-Yates shuffle, so a placebo is the same every run. */
function shuffled<T>(values: T[], seed: number): T[] {
  const out = [...values];
  const rand = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// ---------------------------------------------------------------------------
// The clean comp set.
// ---------------------------------------------------------------------------

/** The categories that never calibrate the size curve: their tokens price in
 * another regime (a bridge token, a staking receipt, an exchange token), so
 * they would drag the line. They are still ranked on the board — only the curve
 * is clean — and their category factor still comes from their own live
 * protocols' residuals against the clean curve. The list is the field's own:
 * the top entry's EXCLUDED_CATEGORIES, reproduced here. */
export const NON_CALIBRATING_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** The super-categories the category factor falls back to, from the top
 * entry's own grouping: a category with no live comparables of its own takes
 * the median residual of its super-category's pool. */
export const SUPER_CATEGORIES: Record<string, string[]> = {
  'Vaults & Curators': ['Risk Curators', 'Onchain Capital Allocator', 'Yield Aggregator', 'Yield', 'Vaults'],
  'Money Markets': ['Lending', 'CDP', 'Collateral Markets', 'Uncollateralized Lending'],
  Trading: ['Dexs', 'Derivatives', 'Basis Trading', 'Options', 'Prediction Market'],
  Bridges: ['Bridge', 'Canonical Bridge', 'Cross Chain Bridge'],
  Staking: ['Liquid Staking', 'Liquid Restaking', 'Restaking', 'Staking Pool'],
  'Real World': ['RWA', 'CeDeFi', 'Insurance'],
};

/** The super-category a category belongs to, or null. */
export function superCategoryOf(category: string | null): string | null {
  if (category === null) return null;
  for (const [group, members] of Object.entries(SUPER_CATEGORIES)) {
    if (members.includes(category)) return group;
  }
  return null;
}

/** The clean comps: the live-token protocols whose category the board can
 * rank — a token, a TVL and a market cap, in a rankable category. In this
 * snapshot that is 90 of the 119 live-token protocols; the 29 set aside are
 * Bridge (6), Canonical Bridge (8), Cross Chain Bridge (4), Liquid Staking
 * (9) and Liquid Restaking (2). CEX is already out of the live set, and no
 * live protocol is a Restaked BTC. */
export function fitLive5(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) =>
      !isPreToken(p) &&
      p.category !== 'CEX' &&
      p.mcap_usd !== null &&
      p.mcap_usd > 0 &&
      p.tvl_usd > 0 &&
      !NON_CALIBRATING_CATEGORIES.has(p.category ?? ''),
  );
}

// ---------------------------------------------------------------------------
// The OLS size curve on the clean comps.
// ---------------------------------------------------------------------------

/** The OLS size curve: log(market cap) against log(TVL), plain least squares
 * on the clean comps. No Huber downweighting: the clean set is already the
 * filter, and the top entry's recipe — the one this build follows — is OLS.
 * The interface is the radar-3 SizeCurve, so the rest of the program (the
 * implied value, the dashboard) needs no change; `downweighted` is 0, because
 * OLS downweights nothing. */
export function fitSizeCurveOLS(live: SnapshotProtocol[]): SizeCurve {
  const xs = live.map((p) => Math.log(p.tvl_usd));
  const ys = live.map((p) => Math.log(p.mcap_usd!));
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i]! - mx) * (xs[i]! - mx);
    sxy += (xs[i]! - mx) * (ys[i]! - my);
  }
  const b = sxx > 0 ? sxy / sxx : 0;
  const a = my - b * mx;
  const pred = ys.map((_, i) => a + b * xs[i]!);
  const resid = ys.map((y, i) => y - pred[i]!);
  const ssTot = ys.reduce((s, y) => s + (y - my) * (y - my), 0);
  const ssRes = resid.reduce((s, r) => s + r * r, 0);
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;
  const residSd = Math.sqrt(ssRes / Math.max(1, n));
  return {
    intercept: round4(a),
    slope: round4(b),
    r2: round4(r2),
    residSd: round4(residSd),
    medianAbsResid: round4(median(resid.map((r) => Math.abs(r)))),
    n,
    downweighted: 0,
  };
}

/** The curve's value for a TVL: the market cap the size curve expects. */
export function curveValue5(curve: SizeCurve, tvlUsd: number): number {
  return Math.exp(curve.intercept + curve.slope * Math.log(Math.max(1, tvlUsd)));
}

// ---------------------------------------------------------------------------
// The category factors, the top entry's recipe.
// ---------------------------------------------------------------------------

/**
 * The category factors: for each category in the snapshot, the median of its
 * live protocols' log-residuals from the curve, winsorised at ±2 log points
 * (one outlier comp — a 400x multiple exists in the snapshot — must not move
 * a whole category's price), shrunk by n/(n+40) toward a factor of 1, then
 * clamped to [0.25, 4.00]. A category with no live protocols of its own falls
 * back to its super-category's pool, and then to 1. The shrink is toward 1,
 * not toward the global median: a category with one or two comps keeps almost
 * none of its own residual, and a category with many keeps most of it.
 *
 * The residuals come from the `live` list passed in. For the board that is all
 * 119 live-token protocols — so an excluded category (Bridge, Liquid Staking
 * and the rest) still gets a factor from its own live protocols, because the
 * factor is a per-category adjustment and those protocols still carry
 * information about their category's multiple; only the curve is clean. For a
 * walk-forward train it is the train's own live protocols, so no test protocol
 * leaks into its own factor.
 */
export function categoryFactors5(
  live: SnapshotProtocol[],
  curve: SizeCurve,
  snapshot: Snapshot,
): { factors: CategoryFactor[]; global: number } {
  const withResid = live.map((p) => ({
    category: p.category ?? 'Other',
    group: superCategoryOf(p.category),
    resid: clamp(Math.log(p.mcap_usd!) - (curve.intercept + curve.slope * Math.log(p.tvl_usd)), -2, 2),
  }));
  const byCat = new Map<string, number[]>();
  for (const r of withResid) {
    const list = byCat.get(r.category);
    if (list) list.push(r.resid);
    else byCat.set(r.category, [r.resid]);
  }
  const globalLog = withResid.length > 0 ? median(withResid.map((r) => r.resid)) : 0;
  const global = round4(Math.exp(globalLog));
  const factors: CategoryFactor[] = [];
  const allCats = [...new Set(snapshot.protocols.map((p) => p.category ?? 'Other'))].sort();
  for (const category of allCats) {
    const own = byCat.get(category);
    if (own !== undefined && own.length > 0) {
      const rawLog = median(own);
      const factor = clamp(Math.exp(rawLog * (own.length / (own.length + 40))), 0.25, 4.0);
      factors.push({ category, factor: round4(factor), comps: own.length, rawLog: round4(rawLog) });
      continue;
    }
    const group = superCategoryOf(category);
    if (group !== null) {
      const pool = withResid.filter((r) => r.group === group).map((r) => r.resid);
      if (pool.length > 0) {
        const rawLog = median(pool);
        const factor = clamp(Math.exp(rawLog * (pool.length / (pool.length + 40))), 0.25, 4.0);
        factors.push({ category, factor: round4(factor), comps: pool.length, rawLog: round4(rawLog) });
        continue;
      }
    }
    factors.push({ category, factor: 1, comps: 0, rawLog: 0 });
  }
  factors.sort((x, y) => y.factor - x.factor || (x.category < y.category ? -1 : x.category > y.category ? 1 : 0));
  return { factors, global };
}

// ---------------------------------------------------------------------------
// The walk-forwards: rolling (primary) and two-fold (secondary).
// ---------------------------------------------------------------------------

/** One rolling walk-forward cut: the cut fraction, the train and test counts,
 * and the median and mean absolute log error on the test. */
export interface RollingFold {
  cut: number;
  nTrain: number;
  nTest: number;
  medianLogErr: number;
  meanLogErr: number;
}

/** The rolling walk-forward: the five cuts, the pooled median and mean
 * absolute log error across all test protocols, and the curve-times-factor
 * pooled median beside the full model's — the curve-times-factor figure is the
 * one the top entry reports, so the two are directly comparable. */
export interface RollingWalkForward {
  folds: RollingFold[];
  pooledMedianLogErr: number;
  pooledMeanLogErr: number;
  pooledMedianLogErrCurveFactor: number;
  nErrs: number;
  nDated: number;
}

/**
 * The rolling walk-forward, the primary metric. The dated clean comps, sorted
 * by listing date, in five cuts (0.5, 0.6, 0.7, 0.8, 0.9): each train is every
 * comp listed before the cut, each test the next 10% of listings (the last cut
 * runs to the end). The curve and the factors are refit on the train alone, so
 * no test protocol leaks into its own prediction. Each test protocol is scored
 * on its full implied value — curve times factor times growth times maturity —
 * against its market cap, and the headline is the pooled median absolute log
 * error across all test protocols, exponentiated. The curve-times-factor error
 * is computed alongside, because that is the figure the top entry reports.
 *
 * The number is smaller than the two-fold's partly because the test is easier:
 * the 22 clean comps with no listing date are out of the test, and each test
 * is only the 10% of listings nearest in time to its train. The entry says so
 * in the dashboard, and keeps the two-fold beside it.
 */
export function rollingWalkForward5(snapshot: Snapshot, liveClean: SnapshotProtocol[]): RollingWalkForward {
  const asOf = snapshot.as_of;
  const dated = liveClean
    .filter((p) => p.listed_at !== null)
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : 0));
  const n = dated.length;
  const folds: RollingFold[] = [];
  const errsFull: number[] = [];
  const errsCF: number[] = [];
  for (const cutf of [0.5, 0.6, 0.7, 0.8, 0.9]) {
    const k = Math.floor(n * cutf);
    const train = dated.slice(0, k);
    const test = cutf < 0.9 ? dated.slice(k, k + Math.max(1, Math.floor(n * 0.1))) : dated.slice(k);
    if (train.length < 10 || test.length < 1) {
      folds.push({ cut: cutf, nTrain: train.length, nTest: test.length, medianLogErr: 0, meanLogErr: 0 });
      continue;
    }
    const curve = fitSizeCurveOLS(train);
    const { factors, global } = categoryFactors5(train, curve, snapshot);
    const errs: number[] = [];
    const errsCf: number[] = [];
    for (const t of test) {
      const v = impliedValue3(t, asOf, curve, factors, global, MODEL);
      errs.push(Math.abs(Math.log(t.mcap_usd!) - Math.log(v.implied)));
      errsCf.push(Math.abs(Math.log(t.mcap_usd!) - Math.log(v.curveValue * v.factor)));
    }
    folds.push({
      cut: cutf,
      nTrain: train.length,
      nTest: test.length,
      medianLogErr: round4(median(errs)),
      meanLogErr: round4(errs.reduce((s, e) => s + e, 0) / errs.length),
    });
    errsFull.push(...errs);
    errsCF.push(...errsCf);
  }
  return {
    folds,
    pooledMedianLogErr: round4(median(errsFull)),
    pooledMeanLogErr: round4(errsFull.reduce((s, e) => s + e, 0) / Math.max(1, errsFull.length)),
    pooledMedianLogErrCurveFactor: round4(median(errsCF)),
    nErrs: errsFull.length,
    nDated: n,
  };
}

/**
 * The two-fold walk-forward, kept as the secondary check: the curve fit on
 * protocols listed before a date and tested on protocols listed after it,
 * twice (2024-06-01 and 2025-01-01), on all live protocols including the
 * undated ones (an undated protocol counts as listed on the snapshot date).
 * The curve is the radar-5 OLS curve, fit on the clean comps in the train;
 * the score is curve-only, exactly as radar-3 and radar-4 scored it, so the
 * number is comparable with theirs (1.456 / 1.394). */
export function walkForwardCurve5(
  snapshot: Snapshot,
  liveClean: SnapshotProtocol[],
  liveAll: SnapshotProtocol[],
): WalkForwardFold[] {
  const asOf = snapshot.as_of;
  const folds: WalkForwardFold[] = [];
  for (const cutoff of ['2024-06-01', '2025-01-01']) {
    const tr = liveClean.filter((p) => (p.listed_at ?? asOf) < cutoff);
    const te = liveAll.filter((p) => (p.listed_at ?? asOf) >= cutoff);
    if (tr.length < 10 || te.length < 5) {
      folds.push({ cutoff, nTrain: tr.length, nTest: te.length, medianLogErr: 0, meanLogErr: 0, slope: 0 });
      continue;
    }
    const curve = fitSizeCurveOLS(tr);
    const errs = te.map((p) => Math.abs(Math.log(p.mcap_usd!) - (curve.intercept + curve.slope * Math.log(p.tvl_usd))));
    folds.push({
      cutoff,
      nTrain: tr.length,
      nTest: te.length,
      medianLogErr: round4(median(errs)),
      meanLogErr: round4(errs.reduce((s, v) => s + v, 0) / errs.length),
      slope: curve.slope,
    });
  }
  return folds;
}

// ---------------------------------------------------------------------------
// The bootstrap ranges, on the radar-5 curve and factors.
// ---------------------------------------------------------------------------

/**
 * The bootstrap: 200 resamples of the live comparables, refitting the OLS
 * curve on the clean comps of each resample and the factors on the resample's
 * full live set, and re-ranking the whole board. A row's range is the 5th to
 * 95th percentile of its implied value and its rank across the resamples. The
 * generator is seeded, so the ranges are the same every run.
 */
export function bootstrapRanges5(
  snapshot: Snapshot,
  boardProtocols: SnapshotProtocol[],
  liveAll: SnapshotProtocol[],
  model: ModelConstants = MODEL,
  draws = 200,
  seed = 0x5eed,
): Map<string, BootstrapRange> {
  const asOf = snapshot.as_of;
  const rand = mulberry32(seed);
  const impliedBySlug = new Map<string, number[]>();
  const rankBySlug = new Map<string, number[]>();
  for (const p of boardProtocols) {
    impliedBySlug.set(p.slug, []);
    rankBySlug.set(p.slug, []);
  }
  for (let draw = 0; draw < draws; draw++) {
    const sample: SnapshotProtocol[] = [];
    for (let i = 0; i < liveAll.length; i++) sample.push(liveAll[Math.floor(rand() * liveAll.length)]!);
    const cleanSample = sample.filter((p) => !NON_CALIBRATING_CATEGORIES.has(p.category ?? ''));
    if (cleanSample.length < 10) continue;
    const curve = fitSizeCurveOLS(cleanSample);
    const { factors, global } = categoryFactors5(sample, curve, snapshot);
    const scored = boardProtocols
      .map((p) => ({ slug: p.slug, implied: impliedValue3(p, asOf, curve, factors, global, model).implied }))
      .sort((x, y) => y.implied - x.implied || (x.slug < y.slug ? -1 : x.slug > y.slug ? 1 : 0));
    scored.forEach((s, i) => {
      impliedBySlug.get(s.slug)!.push(s.implied);
      rankBySlug.get(s.slug)!.push(i + 1);
    });
  }
  const out = new Map<string, BootstrapRange>();
  for (const p of boardProtocols) {
    const vals = [...impliedBySlug.get(p.slug)!].sort((a, b) => a - b);
    const ranks = [...rankBySlug.get(p.slug)!].sort((a, b) => a - b);
    out.set(p.slug, {
      impliedLow: Math.round(percentile(vals, 5)),
      impliedHigh: Math.round(percentile(vals, 95)),
      rankLow: Math.round(percentile(ranks, 5)),
      rankHigh: Math.round(percentile(ranks, 95)),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The placebo and the ablation, on the radar-5 value model.
// ---------------------------------------------------------------------------

/**
 * The placebo, on the radar-5 curve: the curve's R-squared and median absolute
 * log residual, real and shuffled, from the OLS clean fit; the odds' AUCs are
 * the radar-4 placebo's, because the odds model is unchanged. The curve is fit
 * on market caps shuffled among the clean comps, so the fit is on a target with
 * no relation to TVL; a real signal collapses — R-squared near zero — and a
 * signal that survives the shuffle was never in the data.
 */
export function placeboTest5(snapshot: Snapshot): PlaceboResult {
  const base = placeboTest(snapshot);
  const liveClean = fitLive5(snapshot);
  const curve = fitSizeCurveOLS(liveClean);
  const shuffledCaps = shuffled(liveClean.map((p) => p.mcap_usd!), 0x9a7a);
  const liveShuffled = liveClean.map((p, i) => ({ ...p, mcap_usd: shuffledCaps[i]! }));
  const curvePlacebo = fitSizeCurveOLS(liveShuffled);
  return {
    ...base,
    curveR2: curve.r2,
    curveR2Placebo: curvePlacebo.r2,
    curveMedianAbsResid: curve.medianAbsResid,
    curveMedianAbsResidPlacebo: curvePlacebo.medianAbsResid,
  };
}

/** The radar-5 value model's walk-forward error on one fold, for the ablation:
 * fit the OLS clean curve and the factors on older listings, score the newer
 * ones' full implied value against their market cap. The `use` flags choose
 * which terms enter: the curve (or a flat global multiple in its place), the
 * category factor, the growth multiplier and the maturity multiplier. */
function valueFoldError5(
  liveClean: SnapshotProtocol[],
  liveAll: SnapshotProtocol[],
  snapshot: Snapshot,
  cutoff: string,
  use: { curve: boolean; factor: boolean; growth: boolean; maturity: boolean },
): number {
  const asOf = snapshot.as_of;
  const trClean = liveClean.filter((p) => (p.listed_at ?? asOf) < cutoff);
  const trAll = liveAll.filter((p) => (p.listed_at ?? asOf) < cutoff);
  const te = liveAll.filter((p) => (p.listed_at ?? asOf) >= cutoff);
  if (trClean.length < 10 || te.length < 5) return 0;
  const curve = fitSizeCurveOLS(trClean);
  const { factors, global } = categoryFactors5(trAll, curve, snapshot);
  const globalMultiple = median(trAll.map((p) => p.mcap_usd! / p.tvl_usd));
  const errs = te.map((p) => {
    const base = use.curve
      ? Math.exp(curve.intercept + curve.slope * Math.log(p.tvl_usd))
      : p.tvl_usd * globalMultiple;
    const hit = factors.find((f) => f.category === (p.category ?? 'Other'));
    const f = use.factor ? (hit ? hit.factor : clamp(global, 0.25, 4.0)) : 1;
    const age = ageDays(asOf, p.listed_at);
    const g = clamp(finite(p.change_7d, 0), -60, 120);
    const gm = use.growth ? 1 + (g / 100) * MODEL.growth_weight : 1;
    const aFor = age ?? MODEL.unknown_age_days;
    const mm = use.maturity
      ? MODEL.maturity_floor + (Math.min(Math.max(aFor, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range
      : 1;
    return Math.abs(Math.log(Math.max(1, base * f * gm * mm)) - Math.log(p.mcap_usd!));
  });
  return round4(median(errs));
}

/** The value ablation, on the radar-5 model: the full model, then one term out
 * at a time, on the two time folds. */
function ablateValue5(snapshot: Snapshot): AblationRow[] {
  const liveClean = fitLive5(snapshot);
  const liveAll = fitLive(snapshot);
  const variants: Array<[string, { curve: boolean; factor: boolean; growth: boolean; maturity: boolean }, string]> = [
    ['full model', { curve: true, factor: true, growth: true, maturity: true }, 'curve x factor x growth x maturity'],
    ['no curve (flat multiple)', { curve: false, factor: true, growth: true, maturity: true }, 'the global median multiple in place of the fitted curve'],
    ['no category factor', { curve: true, factor: false, growth: true, maturity: true }, 'the factor fixed at 1'],
    ['no growth multiplier', { curve: true, factor: true, growth: false, maturity: true }, 'the growth multiplier fixed at 1'],
    ['no maturity multiplier', { curve: true, factor: true, growth: true, maturity: false }, 'the maturity multiplier fixed at 1'],
  ];
  return variants.map(([name, use, note]) => {
    const a = valueFoldError5(liveClean, liveAll, snapshot, '2024-06-01', use);
    const b = valueFoldError5(liveClean, liveAll, snapshot, '2025-01-01', use);
    return {
      variant: name,
      metric: 'median log error',
      value: round4((a + b) / 2),
      valueA: a,
      valueB: b,
      note,
    };
  });
}

/** The ablation test, radar-5: the value ablation on the new model, the odds
 * ablation from radar-4 (the odds model is unchanged). */
export function ablationTest5(snapshot: Snapshot): AblationResult {
  const base = ablationTest(snapshot);
  return { value: ablateValue5(snapshot), odds: base.odds };
}

// Keep the radar-4 odds and farm helpers in scope for the report: the odds
// model and the farm plan are unchanged in radar-5.
export { evaluateOdds4, fitOdds4, oddsOf4 };
