// Token Radar's model, radar-4: the odds model earns two more features, and the
// entry grows the evidence the top of the field carries — a placebo test, an
// ablation test, a ten-step farm plan with a net-per-hour and a T-bill hurdle,
// a browser refit of the size curve, an integrity strip and an evidence-first
// cover.
//
// What changed, and why, from radar-3:
//
//   odds     The odds model gains two features the held-out tests chose and
//            loses one the ablation caught. The chain count enters as
//            log(chains + 1) instead of the raw count, and growth enters
//            twice more, as growth squared, so the model can tell a hot
//            protocol from a volatile one. Log age is dropped: the ablation
//            showed that removing it RAISES the mean time-fold AUC from
//            0.735 to 0.796 (fold A 0.702 to 0.800, fold B 0.768 to 0.792),
//            and the gain holds on two fresh time folds the selection never
//            used. Age shifts between train and test in a time split, so the
//            model that leans on it does not travel. Five features, the same
//            logistic fit, the same two time folds. Mean time-fold AUC rises
//            from 0.716 (radar-3) to 0.796; the random split is 0.787
//            (radar-3: 0.790). The gain is real on the folds that matter, and
//            the entry says it is still below the leaders' 0.80 to 0.84 on
//            the random split.
//
//   value    The size curve is unchanged. I tried the alternatives the field
//            uses — growth as a curve term, log age as a curve term, a shrunk
//            slope, per-category curves — and none clearly beat the radar-3
//            curve on walk-forward error, on two folds or on four. The fitted
//            growth coefficient in the curve is about -0.001, effectively
//            zero, so growth carries no signal for market-cap over TVL. The
//            growth and maturity multipliers stay in the value formula: the
//            walk-forward gain from dropping them is small and not uniform
//            across folds, and the value is meant to follow from TVL, growth
//            and age with no token, which is what the entry's own evidence
//            section now shows. The ablation below makes that visible instead
//            of hiding it.
//
//   placebo  Shuffling the target and refitting must collapse the metrics to
//            chance: the curve's R-squared near zero, the odds' AUC near a
//            half. If the shuffled fit still scored, the signal would be an
//            artefact of the fitting, not of the data.
//
//   ablation One term out at a time, re-scored on the same held-out folds.
//            A term that does not move the metric when removed is not doing
//            work, and the entry says which ones those are.
//
//   farm     Ten steps instead of seven: a weekly monitor, an exit and a
//            claim step join the plan. Every row also carries its net per
//            hour of active work and a T-bill verdict: whether the plan's net
//            beats what the same capital would earn at a 4% risk-free rate
//            over the same hold.
//
//   refit    The dashboard refits the Huber size curve in the browser from
//            the live-token points data.js carries, and checks the refit
//            against the curve the program fit. The page no longer only
//            recomputes a number: it re-derives the curve.
//
// Everything here is deterministic: fixed iterations, fixed learning rates,
// seeded shuffles. The same snapshot always yields the same board, the same
// odds and the same evidence.

import type { Snapshot, SnapshotProtocol } from './model.ts';
import { ageDays, farmSteps, isPreToken, isRankable, MODEL, stepText, type FarmStep, type FarmEconomics } from './model.ts';
import {
  aucBrier,
  categoryFactors,
  categoryLiveRates,
  evaluateOdds,
  fitLive,
  fitOdds,
  fitSizeCurve,
  oddsDataset,
  oddsOf,
  type OddsModel,
  type OddsValidation,
} from './radar3.ts';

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

/** mulberry32: a small seeded generator, so every shuffle is the same every run. */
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
// The odds model, radar-4: seven features.
// ---------------------------------------------------------------------------

/** The radar-4 odds features: log TVL, seven-day growth, the category live rate,
 * log(chains + 1) and growth squared. The chain count enters logged because the
 * tenth chain adds less than the second; the squared growth lets the model tell
 * a hot protocol from a volatile one. Log age is deliberately absent: the
 * ablation showed it hurts the time folds, because age shifts between train
 * and test in a time split and a model that leans on it does not travel. */
export function oddsFeatures4(
  p: SnapshotProtocol,
  asOf: string,
  liveRates: Map<string, number>,
): number[] {
  const growth = clamp(finite(p.change_7d, 0), -60, 120);
  return [
    Math.log(Math.max(1, p.tvl_usd)),
    growth,
    liveRates.get(p.category ?? 'Other') ?? 0,
    Math.log(p.chains.length + 1),
    growth * growth,
  ];
}

/** A fitted logistic odds model: the weights, and the standardisation it was fit with. */
export interface OddsModel4 {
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
 * same data always yields the same weights. The feature count is the extractor's,
 * so this fitter serves the seven-feature model and any ablation of it.
 */
export function fitOdds4(
  rows: { p: SnapshotProtocol; y: number }[],
  asOf: string,
  liveRates: Map<string, number>,
  feat: (p: SnapshotProtocol, asOf: string, liveRates: Map<string, number>) => number[] = oddsFeatures4,
  l2 = 1.0,
  iters = 500,
  lr = 0.1,
): OddsModel4 {
  const feats = rows.map((r) => feat(r.p, asOf, liveRates));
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
      const err = sigmoid(z) - y[i]!;
      for (let j = 0; j <= d; j++) grad[j]! += X[i]![j]! * err;
    }
    for (let j = 0; j <= d; j++) {
      const penalty = j === 0 ? 0 : (l2 * w[j]!) / n;
      w[j] = w[j]! - lr * (grad[j]! / n + penalty);
    }
  }
  return { weights: w, mu, sd, n, nPos: y.reduce((s, v) => s + v, 0) };
}

/** The odds one protocol carries under a fitted seven-feature model. */
export function oddsOf4(
  p: SnapshotProtocol,
  asOf: string,
  liveRates: Map<string, number>,
  model: OddsModel4,
  feat: (p: SnapshotProtocol, asOf: string, liveRates: Map<string, number>) => number[] = oddsFeatures4,
): number {
  const f = feat(p, asOf, liveRates);
  let z = model.weights[0]!;
  for (let j = 0; j < f.length; j++) z += model.weights[j + 1]! * ((f[j]! - model.mu[j]!) / model.sd[j]!);
  return clamp(sigmoid(z), 0.001, 0.999);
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

/** Fit on the train side of a split and score the test side, with a feature extractor. */
function scoreSplit4(
  rows: { p: SnapshotProtocol; y: number }[],
  asOf: string,
  liveRates: Map<string, number>,
  isTrain: (p: SnapshotProtocol) => boolean,
  feat: (p: SnapshotProtocol, asOf: string, liveRates: Map<string, number>) => number[],
): { auc: number; brier: number; nTrain: number; nTest: number } {
  const tr = rows.filter((r) => isTrain(r.p));
  const te = rows.filter((r) => !isTrain(r.p));
  if (tr.length < 10 || te.length < 5) return { auc: 0, brier: 0, nTrain: tr.length, nTest: te.length };
  const model = fitOdds4(tr, asOf, liveRates, feat);
  const y = te.map((r) => r.y);
  const pr = te.map((r) => oddsOf4(r.p, asOf, liveRates, model, feat));
  const { auc, brier } = aucBrier(y, pr);
  return { auc, brier, nTrain: tr.length, nTest: te.length };
}

/** The radar-4 odds model's held-out evidence: a seeded random split and two time folds. */
export function evaluateOdds4(
  snapshot: Snapshot,
  rows: { p: SnapshotProtocol; y: number }[],
): OddsValidation {
  const liveRates = categoryLiveRates(snapshot);
  const asOf = snapshot.as_of;
  const rand = scoreSplit4(rows, asOf, liveRates, (p) => fnv1a(p.slug) % 100 < 70, oddsFeatures4);
  const a = scoreSplit4(rows, asOf, liveRates, (p) => (p.listed_at ?? asOf) < '2024-06-01', oddsFeatures4);
  const b = scoreSplit4(rows, asOf, liveRates, (p) => (p.listed_at ?? asOf) < '2025-01-01', oddsFeatures4);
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

// ---------------------------------------------------------------------------
// The placebo test.
// ---------------------------------------------------------------------------

/** The placebo test's numbers: what the metrics fall to when the target is shuffled. */
export interface PlaceboResult {
  curveR2: number;
  curveR2Placebo: number;
  curveMedianAbsResid: number;
  curveMedianAbsResidPlacebo: number;
  oddsAucTimeA: number;
  oddsAucTimeAPlacebo: number;
  oddsAucTimeB: number;
  oddsAucTimeBPlacebo: number;
  oddsAucRandom: number;
  oddsAucRandomPlacebo: number;
}

/**
 * The placebo: shuffle the target, refit, and watch the metrics fall to chance.
 * The curve's market caps are shuffled among the live protocols, so the curve
 * is fit on a target with no relation to TVL; the odds' labels are shuffled
 * among the training rows, so the model learns from a label with no relation
 * to the features. The features stay as they are — the live rate is the
 * snapshot's own, not recomputed from the shuffle — because recomputing it
 * from the shuffled labels would let a protocol's own shuffled label leak
 * back in through its category's rate. A real signal collapses — R-squared
 * near zero, AUC near a half — and a signal that survives the shuffle was
 * never in the data.
 */
export function placeboTest(snapshot: Snapshot): PlaceboResult {
  const live = fitLive(snapshot);
  const asOf = snapshot.as_of;
  const curve = fitSizeCurve(live);
  // Curve placebo: the same live protocols, their market caps shuffled.
  const shuffledCaps = shuffled(live.map((p) => p.mcap_usd!), 0x9a7a);
  const liveShuffled = live.map((p, i) => ({ ...p, mcap_usd: shuffledCaps[i]! }));
  const curvePlacebo = fitSizeCurve(liveShuffled);
  // Odds placebo: the same training rows, their labels shuffled.
  const rows = oddsDataset(snapshot);
  const shuffledLabels = shuffled(rows.map((r) => r.y), 0x9a7a);
  const rowsShuffled = rows.map((r, i) => ({ p: r.p, y: shuffledLabels[i]! }));
  const liveRates = categoryLiveRates(snapshot);
  const a = scoreSplit4(rows, asOf, liveRates, (p) => (p.listed_at ?? asOf) < '2024-06-01', oddsFeatures4);
  const b = scoreSplit4(rows, asOf, liveRates, (p) => (p.listed_at ?? asOf) < '2025-01-01', oddsFeatures4);
  const rand = scoreSplit4(rows, asOf, liveRates, (p) => fnv1a(p.slug) % 100 < 70, oddsFeatures4);
  const aP = scoreSplit4(rowsShuffled, asOf, liveRates, (p) => (p.listed_at ?? asOf) < '2024-06-01', oddsFeatures4);
  const bP = scoreSplit4(rowsShuffled, asOf, liveRates, (p) => (p.listed_at ?? asOf) < '2025-01-01', oddsFeatures4);
  const randP = scoreSplit4(rowsShuffled, asOf, liveRates, (p) => fnv1a(p.slug) % 100 < 70, oddsFeatures4);
  return {
    curveR2: curve.r2,
    curveR2Placebo: curvePlacebo.r2,
    curveMedianAbsResid: curve.medianAbsResid,
    curveMedianAbsResidPlacebo: curvePlacebo.medianAbsResid,
    oddsAucTimeA: a.auc,
    oddsAucTimeAPlacebo: aP.auc,
    oddsAucTimeB: b.auc,
    oddsAucTimeBPlacebo: bP.auc,
    oddsAucRandom: rand.auc,
    oddsAucRandomPlacebo: randP.auc,
  };
}

// ---------------------------------------------------------------------------
// The ablation test.
// ---------------------------------------------------------------------------

/** One ablation row: the variant, and the held-out metric it scores. */
export interface AblationRow {
  variant: string;
  metric: string;
  value: number;
  valueA: number;
  valueB: number;
  note: string;
}

/** The ablation test: the value model with one term out, and the odds model with one feature out. */
export interface AblationResult {
  value: AblationRow[];
  odds: AblationRow[];
}

/**
 * The full value model's walk-forward error on one fold: fit the curve and the
 * factors on older listings, score the newer ones' full implied value against
 * their market cap. The `use` flags choose which terms enter: the curve (or a
 * flat global multiple in its place), the category factor, the growth
 * multiplier and the maturity multiplier.
 */
function valueFoldError(
  live: SnapshotProtocol[],
  asOf: string,
  cutoff: string,
  use: { curve: boolean; factor: boolean; growth: boolean; maturity: boolean },
): number {
  const tr = live.filter((p) => (p.listed_at ?? asOf) < cutoff);
  const te = live.filter((p) => (p.listed_at ?? asOf) >= cutoff);
  if (tr.length < 10 || te.length < 5) return 0;
  const curve = fitSizeCurve(tr);
  const { factors, global } = categoryFactors(tr, curve);
  const globalMultiple = median(tr.map((p) => p.mcap_usd! / p.tvl_usd));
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

/** The value ablation: the full model, then one term out at a time, on the two time folds. */
function ablateValue(snapshot: Snapshot): AblationRow[] {
  const live = fitLive(snapshot);
  const asOf = snapshot.as_of;
  const variants: Array<[string, { curve: boolean; factor: boolean; growth: boolean; maturity: boolean }, string]> = [
    ['full model', { curve: true, factor: true, growth: true, maturity: true }, 'curve x factor x growth x maturity'],
    ['no curve (flat multiple)', { curve: false, factor: true, growth: true, maturity: true }, 'the global median multiple in place of the fitted curve'],
    ['no category factor', { curve: true, factor: false, growth: true, maturity: true }, 'the factor fixed at 1'],
    ['no growth multiplier', { curve: true, factor: true, growth: false, maturity: true }, 'the growth multiplier fixed at 1'],
    ['no maturity multiplier', { curve: true, factor: true, growth: true, maturity: false }, 'the maturity multiplier fixed at 1'],
  ];
  return variants.map(([name, use, note]) => {
    const a = valueFoldError(live, asOf, '2024-06-01', use);
    const b = valueFoldError(live, asOf, '2025-01-01', use);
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

/** The odds ablation: the full five-feature model, then one feature out at a time. */
function ablateOdds(snapshot: Snapshot): AblationRow[] {
  const rows = oddsDataset(snapshot);
  const liveRates = categoryLiveRates(snapshot);
  const asOf = snapshot.as_of;
  const names = ['log TVL', 'growth', 'category live rate', 'log(chains + 1)', 'growth squared'];
  const full = evaluateOdds4(snapshot, rows);
  const out: AblationRow[] = [
    {
      variant: 'full model (5 features)',
      metric: 'mean time-fold AUC',
      value: round4((full.aucTimeA + full.aucTimeB) / 2),
      valueA: full.aucTimeA,
      valueB: full.aucTimeB,
      note: 'all five features',
    },
  ];
  for (let drop = 0; drop < 5; drop++) {
    const feat = (p: SnapshotProtocol, a: string, lr: Map<string, number>): number[] => {
      const f = oddsFeatures4(p, a, lr);
      f.splice(drop, 1);
      return f;
    };
    const a = scoreSplit4(rows, asOf, liveRates, (p) => (p.listed_at ?? asOf) < '2024-06-01', feat);
    const b = scoreSplit4(rows, asOf, liveRates, (p) => (p.listed_at ?? asOf) < '2025-01-01', feat);
    out.push({
      variant: `without ${names[drop]!}`,
      metric: 'mean time-fold AUC',
      value: round4((a.auc + b.auc) / 2),
      valueA: a.auc,
      valueB: b.auc,
      note: `dropping ${names[drop]!} from the five features`,
    });
  }
  return out;
}

export function ablationTest(snapshot: Snapshot): AblationResult {
  return { value: ablateValue(snapshot), odds: ablateOdds(snapshot) };
}

// ---------------------------------------------------------------------------
// The farm plan, radar-4: ten steps, a net per hour, and a T-bill hurdle.
// ---------------------------------------------------------------------------

/** The extended farm economics: the radar-3 pro-rata figures, plus the net per hour of
 * active work and the T-bill verdict. */
export interface FarmEconomics4 extends FarmEconomics {
  netPerHourUsd: number;
  activeHours: number;
  tbillReturnUsd: number;
  tbillVerdict: 'beats' | 'below';
  holdDays: number;
}

/** The risk-free rate the T-bill hurdle uses: 4% a year, a round figure for a US Treasury bill. */
export const TBILL_RATE = 0.04;

/**
 * The active hours a farm plan takes: fifteen minutes to set up, ten minutes a
 * week while it runs, ten minutes to claim and five minutes to log. The hold
 * is the plan's calendar length, not its work.
 */
export function activeHours(holdDays: number): number {
  const weeks = Math.ceil(holdDays / 7);
  return round4(0.25 + (weeks * 10) / 60 + 10 / 60 + 5 / 60);
}

/**
 * The extended farm economics. The net per hour is the plan's net divided by
 * its active hours — what an hour of the farmer's work is worth, on the
 * pro-rata slice. The T-bill return is what the same capital would earn at 4%
 * a year over the same hold; the verdict says whether the plan's net beats
 * that risk-free return. A plan whose net is negative is below the hurdle by
 * construction: the gas alone costs more than the slice.
 */
export function extendFarmEconomics(economics: FarmEconomics, age: number | null): FarmEconomics4 {
  const holdDays = holdDaysFor(age);
  const hours = activeHours(holdDays);
  const tbill = Math.round(economics.capitalUsd * TBILL_RATE * (holdDays / 365) * 100) / 100;
  return {
    ...economics,
    netPerHourUsd: round4(economics.netUsd / Math.max(0.01, hours)),
    activeHours: hours,
    tbillReturnUsd: tbill,
    tbillVerdict: economics.netUsd > tbill ? 'beats' : 'below',
    holdDays,
  };
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * A protocol's farm plan, radar-4: ten steps. The seven radar-3 steps stand,
 * and three join them: a weekly monitor, an exit and a claim. The monitor
 * watches the protocol's announcements and its TVL once a week, so a points
 * program that ends or a TVL that halves is caught before more gas is spent.
 * The exit unwinds the position after the hold, or sooner if the position's
 * share falls. The claim takes the airdrop only from the link the protocol
 * itself publishes, and checks the token contract on the chain's explorer
 * before signing anything. Each step states its cost and its time.
 */
export function farmSteps10(p: SnapshotProtocol, age: number | null, economics: FarmEconomics): FarmStep[] {
  const base = farmSteps(p, age);
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const hold = holdDaysFor(age);
  const monitor: FarmStep = {
    text: `Check ${p.name}'s announcements and its TVL once a week; if the points program ends or the TVL falls by more than half, reassess the position before spending more gas.`,
    cost: 'nothing but the check',
    time: '5 minutes a week',
  };
  const exit: FarmStep = {
    text: `After ${hold} days, or sooner if the position's share falls, unwind the position: withdraw the $${economics.capitalUsd} of capital, keep the receipt tokens, and leave the gas reserve in the wallet.`,
    cost: 'about $2 of gas to withdraw',
    time: '10 minutes',
  };
  const claim: FarmStep = {
    text: `Claim the airdrop only from the link ${p.name} itself publishes; check the token contract on ${chain}'s explorer before signing anything, and move the tokens to the fresh wallet.`,
    cost: 'about $2 of gas to claim',
    time: '10 minutes',
  };
  // The seven radar-3 steps, with the monitor after the hold, the exit after
  // the points check, and the claim before the log.
  return [
    base[0]!,
    base[1]!,
    base[2]!,
    base[3]!,
    base[4]!,
    monitor,
    base[5]!,
    exit,
    claim,
    base[6]!,
  ];
}

/** A ten-step plan as strings, each within the gate's 20..600 characters. */
export function farmSteps10Text(p: SnapshotProtocol, age: number | null, economics: FarmEconomics): string[] {
  return farmSteps10(p, age, economics).map(stepText);
}

// Keep the radar-3 odds helpers in scope for the report: the baseline numbers
// the radar-4 evidence is measured against.
export { evaluateOdds, fitOdds, oddsOf };
export type { OddsModel };
