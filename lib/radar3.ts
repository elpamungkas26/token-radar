// Token Radar's model, radar-3: the size curve, peer odds, bootstrap ranges and
// walk-forward evidence, fitted on the snapshot's own live-token protocols.
//
// radar-3 replaces radar-2's flat category median with a fitted size curve:
// log(market cap) against log(TVL), fit robustly (Huber) so a few giant ratios
// cannot drag the line. Each category then carries a factor: the median of its
// live protocols' log-residuals from the curve, shrunk toward the global median
// and clamped, so a category with one wild outlier cannot dominate the board.
// Implied value is the curve's value for the protocol's TVL, times its category
// factor, times the growth and maturity adjustments radar-2 already used.
//
// On top of the value, radar-3 adds three pieces of evidence, all computed from
// the snapshot at run time, so the dashboard can show its own working:
//   peer odds    a logistic model of which protocols already have a token,
//                from log TVL, log age, seven-day growth, the category's live
//                rate and the chain count; reported with held-out AUC and Brier.
//   bootstrap    200 resamples of the live comparables, refitting the curve and
//                the factors each time, giving every row an implied-value range
//                and a rank range (the central 90%).
//   walk-forward the curve and the odds fitted on older listings and tested on
//                newer ones, in two folds, so the numbers are out-of-sample.
//
// Everything here is deterministic: fixed iterations, fixed learning rates, a
// seeded generator for the bootstrap. The same snapshot always yields the same
// board, the same odds and the same ranges.

import type { Snapshot, SnapshotProtocol } from './model.ts';
import { ageDays, isPreToken, isRankable } from './model.ts';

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

/** FNV-1a: a deterministic hash of a string, for the reproducible random split. */
function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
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

/** The live-token protocols a fit may use: a token, a TVL and a market cap, no CEX. */
export function fitLive(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
}

/** The size curve: log(market cap) against log(TVL), fit robustly. */
export interface SizeCurve {
  intercept: number;
  slope: number;
  r2: number;
  residSd: number;
  medianAbsResid: number;
  n: number;
  downweighted: number;
}

/**
 * A Huber fit of log(mcap) = a + b log(TVL), by iteratively reweighted least
 * squares. The weights are 1 inside 1.345 robust standard deviations and fall
 * as 1/|u| outside, so a protocol whose market cap is a hundred times its TVL
 * cannot pull the line. The scale is the median absolute deviation, rescaled.
 */
export function fitSizeCurve(live: SnapshotProtocol[]): SizeCurve {
  const xs = live.map((p) => Math.log(p.tvl_usd));
  const ys = live.map((p) => Math.log(p.mcap_usd!));
  const n = xs.length;
  // Plain least squares to start.
  let a = 0;
  let b = 0;
  {
    const mx = xs.reduce((s, v) => s + v, 0) / n;
    const my = ys.reduce((s, v) => s + v, 0) / n;
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      sxx += (xs[i]! - mx) * (xs[i]! - mx);
      sxy += (xs[i]! - mx) * (ys[i]! - my);
    }
    b = sxx > 0 ? sxy / sxx : 0;
    a = my - b * mx;
  }
  let downweighted = 0;
  for (let iter = 0; iter < 60; iter++) {
    const resid = ys.map((y, i) => y - (a + b * xs[i]!));
    const med = median(resid);
    const mad = median(resid.map((r) => Math.abs(r - med))) * 1.4826;
    const scale = mad > 1e-9 ? mad : Math.sqrt(resid.reduce((s, r) => s + r * r, 0) / Math.max(1, n));
    const c = 1.345;
    const w = resid.map((r) => {
      const u = r / (c * scale);
      return Math.abs(u) <= 1 ? 1 : 1 / Math.abs(u);
    });
    downweighted = w.filter((v) => v < 0.999).length;
    // Weighted least squares for a 2x2 system: solve (A'WA) beta = A'Wy.
    let s00 = 0;
    let s01 = 0;
    let s11 = 0;
    let t0 = 0;
    let t1 = 0;
    for (let i = 0; i < n; i++) {
      const wi = w[i]!;
      const xi = xs[i]!;
      const yi = ys[i]!;
      s00 += wi;
      s01 += wi * xi;
      s11 += wi * xi * xi;
      t0 += wi * yi;
      t1 += wi * xi * yi;
    }
    const det = s00 * s11 - s01 * s01;
    if (Math.abs(det) < 1e-12) break;
    const na = (t0 * s11 - t1 * s01) / det;
    const nb = (s00 * t1 - s01 * t0) / det;
    const shift = Math.max(Math.abs(na - a), Math.abs(nb - b));
    a = na;
    b = nb;
    if (shift < 1e-10) break;
  }
  const pred = ys.map((_, i) => a + b * xs[i]!);
  const resid = ys.map((y, i) => y - pred[i]!);
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  const ssTot = ys.reduce((s, y) => s + (y - meanY) * (y - meanY), 0);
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
    downweighted,
  };
}

/** The curve's value for a TVL: the market cap the size curve expects. */
export function curveValue(curve: SizeCurve, tvlUsd: number): number {
  return Math.exp(curve.intercept + curve.slope * Math.log(Math.max(1, tvlUsd)));
}

/** One category's factor on the curve, with its evidence. */
export interface CategoryFactor {
  category: string;
  factor: number;
  comps: number;
  rawLog: number;
}

/**
 * The category factors: for each category, the median of its live protocols'
 * log-residuals from the curve (log mcap minus log curve value), shrunk in log
 * space toward the global median log-residual by the count of live protocols
 * (weight n / (n + 4)), then exponentiated and clamped to [0.25, 4.00]. A
 * category with one wild outlier cannot dominate the board: the median ignores
 * it, the shrink pulls it toward the global figure, and the clamp caps it.
 */
export function categoryFactors(
  live: SnapshotProtocol[],
  curve: SizeCurve,
): { factors: CategoryFactor[]; global: number } {
  const byCat = new Map<string, number[]>();
  const allLog: number[] = [];
  for (const p of live) {
    const lr = Math.log(p.mcap_usd!) - (curve.intercept + curve.slope * Math.log(p.tvl_usd));
    allLog.push(lr);
    const key = p.category ?? 'Other';
    const list = byCat.get(key);
    if (list) list.push(lr);
    else byCat.set(key, [lr]);
  }
  const globalLog = allLog.length > 0 ? median(allLog) : 0;
  const global = Math.exp(globalLog);
  const factors: CategoryFactor[] = [];
  for (const [category, lrs] of byCat) {
    const rawLog = median(lrs);
    const w = lrs.length / (lrs.length + 4);
    const shrunk = w * rawLog + (1 - w) * globalLog;
    const factor = clamp(Math.exp(shrunk), 0.25, 4.0);
    factors.push({ category, factor: round4(factor), comps: lrs.length, rawLog: round4(rawLog) });
  }
  factors.sort((x, y) => y.factor - x.factor || (x.category < y.category ? -1 : x.category > y.category ? 1 : 0));
  return { factors, global: round4(global) };
}

/** The factor one protocol's category carries. */
export function factorFor(
  p: SnapshotProtocol,
  factors: CategoryFactor[],
  global: number,
): { factor: number; comps: number } {
  const hit = factors.find((f) => f.category === (p.category ?? 'Other'));
  if (hit) return { factor: hit.factor, comps: hit.comps };
  return { factor: clamp(global, 0.25, 4.0), comps: 0 };
}

/** The radar-3 implied value: the curve, the category factor, growth, maturity. */
export function impliedValue3(
  protocol: SnapshotProtocol,
  asOf: string,
  curve: SizeCurve,
  factors: CategoryFactor[],
  globalFactor: number,
  model: { growth_weight: number; growth_floor: number; growth_cap: number; maturity_floor: number; maturity_range: number; maturity_days: number; unknown_age_days: number },
): { implied: number; curveValue: number; factor: number; comps: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { factor, comps } = factorFor(protocol, factors, globalFactor);
  const cv = curveValue(curve, protocol.tvl_usd);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const implied = Math.max(1, Math.round(cv * factor * growthMult * maturityMult));
  return { implied, curveValue: cv, factor, comps, growthPct, growthMult, maturityMult, age };
}

/** The share of protocols in each category that already have a token. */
export function categoryLiveRates(snapshot: Snapshot): Map<string, number> {
  const total = new Map<string, number>();
  const liveCount = new Map<string, number>();
  for (const p of snapshot.protocols) {
    if (p.category === 'CEX') continue;
    const key = p.category ?? 'Other';
    total.set(key, (total.get(key) ?? 0) + 1);
    if (!isPreToken(p)) liveCount.set(key, (liveCount.get(key) ?? 0) + 1);
  }
  const out = new Map<string, number>();
  for (const [key, n] of total) out.set(key, (liveCount.get(key) ?? 0) / n);
  return out;
}

/** The odds model's training set: confirmed trading tokens against truly pre-token protocols.
 * A positive is a protocol with a market cap: a token that trades. A negative is a protocol
 * that records no token at all (no market cap, no CoinGecko id, no symbol) and is rankable.
 * The middle group — a token identifier but no market cap — is left out: its label is
 * ambiguous, and training on it would teach the model that a named-but-unpriced token
 * counts as a launch. No CEX. */
export function oddsDataset(snapshot: Snapshot): { p: SnapshotProtocol; y: number }[] {
  const out: { p: SnapshotProtocol; y: number }[] = [];
  for (const p of snapshot.protocols) {
    if (p.category === 'CEX') continue;
    if (p.mcap_usd !== null && p.mcap_usd > 0) {
      out.push({ p, y: 1 });
    } else if (isPreToken(p) && isRankable(p)) {
      out.push({ p, y: 0 });
    }
  }
  return out;
}

/** The odds features: log TVL, log age, seven-day growth, the category live rate, chain count. */
export function oddsFeatures(
  p: SnapshotProtocol,
  asOf: string,
  liveRates: Map<string, number>,
): number[] {
  const age = ageDays(asOf, p.listed_at);
  const ageForModel = age ?? 365;
  const growth = clamp(finite(p.change_7d, 0), -60, 120);
  return [
    Math.log(Math.max(1, p.tvl_usd)),
    Math.log(ageForModel + 1),
    growth,
    liveRates.get(p.category ?? 'Other') ?? 0,
    p.chains.length,
  ];
}

/** A fitted logistic odds model: the weights, and the standardisation it was fit with. */
export interface OddsModel {
  weights: number[];
  mu: number[];
  sd: number[];
  n: number;
  nPos: number;
}

function sigmoid(z: number): number {
  const c = clamp(z, -30, 30);
  return 1 / (1 + Math.exp(-c));
}

/**
 * A logistic regression by gradient descent: fixed 500 steps at rate 0.1, L2 1.0
 * on every weight but the intercept, from zero, on standardised features. The
 * same data always yields the same weights.
 */
export function fitOdds(
  rows: { p: SnapshotProtocol; y: number }[],
  asOf: string,
  liveRates: Map<string, number>,
  l2 = 1.0,
  iters = 500,
  lr = 0.1,
): OddsModel {
  const feats = rows.map((r) => oddsFeatures(r.p, asOf, liveRates));
  const d = feats[0]!.length;
  const mu: number[] = [];
  const sd: number[] = [];
  for (let j = 0; j < d; j++) {
    const col = feats.map((f) => f[j]!);
    const m = col.reduce((s, v) => s + v, 0) / col.length;
    const variance = col.reduce((s, v) => s + (v - m) * (v - m), 0) / col.length;
    mu.push(m);
    sd.push(Math.sqrt(variance) > 1e-12 ? Math.sqrt(variance) : 1);
  }
  const n = rows.length;
  const X = feats.map((f) => [1, ...f.map((v, j) => (v - mu[j]!) / sd[j]!)]);
  const y = rows.map((r) => r.y);
  const w = new Array<number>(d + 1).fill(0);
  for (let step = 0; step < iters; step++) {
    const grad = new Array<number>(d + 1).fill(0);
    for (let i = 0; i < n; i++) {
      let z = 0;
      for (let j = 0; j <= d; j++) z += w[j]! * X[i]![j]!;
      const pr = sigmoid(z);
      const err = pr - y[i]!;
      for (let j = 0; j <= d; j++) grad[j]! += X[i]![j]! * err;
    }
    for (let j = 0; j <= d; j++) {
      const penalty = j === 0 ? 0 : (l2 * w[j]!) / n;
      w[j] = w[j]! - lr * (grad[j]! / n + penalty);
    }
  }
  return { weights: w, mu, sd, n, nPos: y.reduce((s, v) => s + v, 0) };
}

/** The odds one protocol carries under a fitted model: the share of similar protocols that already have a token. */
export function oddsOf(p: SnapshotProtocol, asOf: string, liveRates: Map<string, number>, model: OddsModel): number {
  const f = oddsFeatures(p, asOf, liveRates);
  let z = model.weights[0]!;
  for (let j = 0; j < f.length; j++) z += model.weights[j + 1]! * ((f[j]! - model.mu[j]!) / model.sd[j]!);
  return clamp(sigmoid(z), 0.001, 0.999);
}

/** The area under the ROC curve (pairwise, ties half) and the Brier score. */
export function aucBrier(y: number[], pr: number[]): { auc: number; brier: number } {
  const pos: number[] = [];
  const neg: number[] = [];
  let brier = 0;
  for (let i = 0; i < y.length; i++) {
    brier += (pr[i]! - y[i]!) * (pr[i]! - y[i]!);
    if (y[i] === 1) pos.push(pr[i]!);
    else neg.push(pr[i]!);
  }
  let wins = 0;
  for (const a of pos) {
    for (const b of neg) {
      if (a > b) wins += 1;
      else if (a === b) wins += 0.5;
    }
  }
  const auc = pos.length > 0 && neg.length > 0 ? wins / (pos.length * neg.length) : 0;
  return { auc: round4(auc), brier: round4(brier / Math.max(1, y.length)) };
}

/** The odds model's held-out evidence: a seeded random split and two time folds. */
export interface OddsValidation {
  aucRandom: number;
  brierRandom: number;
  aucTimeA: number;
  brierTimeA: number;
  aucTimeB: number;
  brierTimeB: number;
  n: number;
  nPos: number;
  nTrainA: number;
  nTestA: number;
  nTrainB: number;
  nTestB: number;
}

function splitRandom(p: SnapshotProtocol): boolean {
  return fnv1a(p.slug) % 100 < 70;
}

function splitTime(p: SnapshotProtocol, cutoff: string, asOf: string): boolean {
  const d = p.listed_at ?? asOf;
  return d < cutoff;
}

/** Fit on the train side of a split and score the test side. */
function scoreSplit(
  rows: { p: SnapshotProtocol; y: number }[],
  asOf: string,
  liveRates: Map<string, number>,
  isTrain: (p: SnapshotProtocol) => boolean,
): { auc: number; brier: number; nTrain: number; nTest: number } {
  const tr = rows.filter((r) => isTrain(r.p));
  const te = rows.filter((r) => !isTrain(r.p));
  if (tr.length < 10 || te.length < 5) return { auc: 0, brier: 0, nTrain: tr.length, nTest: te.length };
  const model = fitOdds(tr, asOf, liveRates);
  const y = te.map((r) => r.y);
  const pr = te.map((r) => oddsOf(r.p, asOf, liveRates, model));
  const { auc, brier } = aucBrier(y, pr);
  return { auc, brier, nTrain: tr.length, nTest: te.length };
}

export function evaluateOdds(
  snapshot: Snapshot,
  rows: { p: SnapshotProtocol; y: number }[],
): OddsValidation {
  const liveRates = categoryLiveRates(snapshot);
  const asOf = snapshot.as_of;
  const rand = scoreSplit(rows, asOf, liveRates, splitRandom);
  const a = scoreSplit(rows, asOf, liveRates, (p) => splitTime(p, '2024-06-01', asOf));
  const b = scoreSplit(rows, asOf, liveRates, (p) => splitTime(p, '2025-01-01', asOf));
  return {
    aucRandom: rand.auc,
    brierRandom: rand.brier,
    aucTimeA: a.auc,
    brierTimeA: a.brier,
    aucTimeB: b.auc,
    brierTimeB: b.brier,
    n: rows.length,
    nPos: rows.reduce((s, r) => s + r.y, 0),
    nTrainA: a.nTrain,
    nTestA: a.nTest,
    nTrainB: b.nTrain,
    nTestB: b.nTest,
  };
}

/** One walk-forward fold of the size curve: fit on older listings, test on newer ones. */
export interface WalkForwardFold {
  cutoff: string;
  nTrain: number;
  nTest: number;
  medianLogErr: number;
  meanLogErr: number;
  slope: number;
}

/** Two walk-forward folds of the size curve, by listing date. */
export function walkForwardCurve(snapshot: Snapshot, live: SnapshotProtocol[]): WalkForwardFold[] {
  const asOf = snapshot.as_of;
  const folds: WalkForwardFold[] = [];
  for (const cutoff of ['2024-06-01', '2025-01-01']) {
    const tr = live.filter((p) => (p.listed_at ?? asOf) < cutoff);
    const te = live.filter((p) => (p.listed_at ?? asOf) >= cutoff);
    if (tr.length < 10 || te.length < 5) {
      folds.push({ cutoff, nTrain: tr.length, nTest: te.length, medianLogErr: 0, meanLogErr: 0, slope: 0 });
      continue;
    }
    const curve = fitSizeCurve(tr);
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

/** One row's bootstrap ranges: the central 90% of its implied value and its rank. */
export interface BootstrapRange {
  impliedLow: number;
  impliedHigh: number;
  rankLow: number;
  rankHigh: number;
}

/**
 * The bootstrap: 200 resamples of the live comparables, refitting the curve and
 * the factors each time and re-ranking the whole board. A row's range is the
 * 5th to 95th percentile of its implied value and its rank across the resamples.
 * The generator is seeded, so the ranges are the same every run.
 */
export function bootstrapRanges(
  snapshot: Snapshot,
  boardProtocols: SnapshotProtocol[],
  live: SnapshotProtocol[],
  model: { growth_weight: number; growth_floor: number; growth_cap: number; maturity_floor: number; maturity_range: number; maturity_days: number; unknown_age_days: number },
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
    for (let i = 0; i < live.length; i++) sample.push(live[Math.floor(rand() * live.length)]!);
    const curve = fitSizeCurve(sample);
    const { factors, global } = categoryFactors(sample, curve);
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

/** The farm economics of one row: what the plan costs, and what its capital is a share of. */
export interface FarmEconomics {
  capitalUsd: number;
  gasUsd: number;
  totalCostUsd: number;
  prorataValueUsd: number;
  netUsd: number;
  netRatio: number;
}

/**
 * Pro-rata farm economics. The capital is the position the plan opens; the gas
 * is the sunk cost of the plan's transactions over its hold (about $3 to open,
 * $4–8 to set the position up, about $2 a week while it runs). The pro-rata
 * value is the row's implied value times the capital's share of the protocol's
 * TVL: the slice of the launch that capital is a share of. The net is that
 * slice minus the gas, and the ratio is the slice divided by the gas. The slice
 * is a floor, not a promise: airdrops reward activity, not TVL share, so the
 * real upside is the option, and the gas is the price of holding it.
 */
export function farmEconomics(
  protocol: SnapshotProtocol,
  age: number | null,
  impliedUsd: number,
): FarmEconomics {
  const capital = protocol.tvl_usd >= 5_000_000_000 ? 250 : protocol.tvl_usd >= 1_000_000_000 ? 150 : protocol.tvl_usd >= 100_000_000 ? 100 : 50;
  const hold = age === null ? 30 : age < 180 ? 60 : age < 365 ? 45 : 30;
  const setupGas = capital >= 150 ? 8 : 4;
  const weeklyGas = 2 * Math.ceil(hold / 7);
  const gas = 3 + setupGas + weeklyGas;
  const prorata = protocol.tvl_usd > 0 ? (impliedUsd * capital) / protocol.tvl_usd : 0;
  const prorataRounded = Math.round(prorata * 100) / 100;
  return {
    capitalUsd: capital,
    gasUsd: gas,
    totalCostUsd: gas,
    prorataValueUsd: prorataRounded,
    netUsd: Math.round((prorataRounded - gas) * 100) / 100,
    netRatio: gas > 0 ? round4(prorataRounded / gas) : 0,
  };
}
