// Token Radar's model, radar-5: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// every rankable pre-token protocol below the watchlist floor: the early rows the radar exists to
// find. A protocol is pre-token when its record carries no token (no market cap, no CoinGecko id,
// no symbol); the live-token protocols are kept apart and shown with the market's own values, never
// mixed into the ranked board.
//
// Implied value follows only from the snapshot's own figures, through a fitted size curve:
//
//   curve      log(market cap) = a + b log(TVL), fit by OLS on the 90 live-token
//              protocols in a rankable category — Bridge, Liquid Staking and the
//              rest never calibrate it, because their tokens price in another
//              regime. The excluded categories are still ranked; only the curve
//              is clean.
//   factor     the category's factor on the curve: the median of its live protocols'
//              winsorised log-residuals, shrunk by n/(n+40) toward a factor of 1,
//              falling back to the super-category pool and then to 1.
//   base       = curve value for the protocol's TVL, times its category factor
//   growth     = clamp(change_7d, -60, 120) per cent
//   growthMult = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity   = 0.65 + min(age_days, 1460) / 1460 x 0.55   (age_days unknown: 365)
//   implied    = max(1, round(base x growthMult x maturity))
//
// Each row also carries peer odds (a logistic model of which protocols already have a token),
// a bootstrap rank and implied-value range (200 resamples of the live comparables), and
// pro-rata farm economics (the launch slice its capital is a share of, against the plan's
// gas), plus a net per hour and a T-bill verdict (radar-4). The evidence — the curve's fit,
// the odds' held-out AUC and Brier, the walk-forward errors (a rolling dated-only one as the
// headline and the old two-fold as a secondary check), a placebo test and an ablation
// test — is computed from the snapshot at run time and shown on the dashboard,
// so the board's own working is visible. The constants are stated in the dashboard, and the
// page recomputes every row from the same figures and refits the curve in the browser.

import {
  categoryLiveRates,
  farmEconomics,
  fitLive,
  impliedValue3,
  oddsDataset,
} from './radar3.ts';
import {
  evaluateOdds4,
  extendFarmEconomics,
  farmSteps10Text,
  fitOdds4,
  oddsOf4,
  type AblationResult,
  type PlaceboResult,
} from './radar4.ts';
import {
  ablationTest5,
  bootstrapRanges5,
  categoryFactors5,
  fitLive5,
  fitSizeCurveOLS,
  NON_CALIBRATING_CATEGORIES,
  placeboTest5,
  rollingWalkForward5,
  walkForwardCurve5,
} from './radar5.ts';

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  shrink_prior: number;
  multiple_floor: number;
  multiple_cap: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.6,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.65,
  maturity_range: 0.55,
  maturity_days: 1460,
  unknown_age_days: 365,
  shrink_prior: 4,
  multiple_floor: 0.05,
  multiple_cap: 1.0,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-5';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** The farm economics of one row: the plan's sunk cost against the launch slice its capital is a share of,
 * plus the net per hour of active work and the T-bill verdict (radar-4). */
export interface FarmEconomics {
  capitalUsd: number;
  gasUsd: number;
  totalCostUsd: number;
  prorataValueUsd: number;
  netUsd: number;
  netRatio: number;
  netPerHourUsd: number;
  activeHours: number;
  tbillReturnUsd: number;
  tbillVerdict: 'beats' | 'below';
  holdDays: number;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  odds: number;
  rank_low: number;
  rank_high: number;
  implied_low: number;
  implied_high: number;
  model: {
    multiple: number;
    multiple_comps: number;
    curve_value: number;
    factor: number;
    factor_comps: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
  farm_economics: FarmEconomics;
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  odds: number;
  rank_low: number;
  rank_high: number;
  implied_low: number;
  implied_high: number;
  multiple: number;
  multiple_comps: number;
  curve_value: number;
  factor: number;
  factor_comps: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  farm_economics: FarmEconomics;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** The size curve, for the model panel and the evidence section. */
export interface SizeCurveView {
  intercept: number;
  slope: number;
  r2: number;
  residSd: number;
  medianAbsResid: number;
  n: number;
  downweighted: number;
}

/** One category's factor on the size curve, for the model panel. */
export interface CategoryFactorView {
  category: string;
  factor: number;
  comps: number;
  rawLog: number;
}

/** The odds model's held-out evidence, for the evidence section. */
export interface OddsValidationView {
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

/** One walk-forward fold of the size curve, for the evidence section. */
export interface WalkForwardView {
  cutoff: string;
  nTrain: number;
  nTest: number;
  medianLogErr: number;
  meanLogErr: number;
  slope: number;
}

/** One rolling walk-forward cut (radar-5, primary metric), for the evidence section. */
export interface WalkForwardRollingView {
  cut: number;
  nTrain: number;
  nTest: number;
  medianLogErr: number;
  meanLogErr: number;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  /** The number of protocols in the snapshot, so the dashboard can state its coverage. */
  protocol_count: number;
  curve: SizeCurveView;
  /** The live-token protocols the size curve was fit on, as [tvl_usd, mcap_usd] pairs, so the
   * dashboard can draw the curve against its own evidence and refit it in the browser. */
  curve_points: [number, number][];
  /** The number of clean comps the curve was fit on (radar-5): the live-token
   * protocols in a rankable category. */
  curve_comps: number;
  /** The categories that never calibrate the curve (radar-5). */
  curve_excluded_categories: string[];
  factors: CategoryFactorView[];
  odds_validation: OddsValidationView;
  walkforward: WalkForwardView[];
  /** The rolling walk-forward (radar-5, primary metric): the five cuts, the
   * pooled median and mean log error, and the curve-times-factor pooled median
   * beside the full model's, so the two are directly comparable. */
  walkforward_rolling: {
    folds: WalkForwardRollingView[];
    pooledMedianLogErr: number;
    pooledMeanLogErr: number;
    pooledMedianLogErrCurveFactor: number;
    nErrs: number;
    nDated: number;
  };
  /** The placebo test (radar-4): what the metrics fall to when the target is shuffled. */
  placebo: PlaceboResult;
  /** The ablation test (radar-4): one term out at a time, re-scored on the same held-out folds. */
  ablation: AblationResult;
  watchlist_slugs: string[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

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

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/**
 * The category multiples, calibrated on the snapshot itself: for every category, the median
 * market-cap/TVL of its live-token protocols, shrunk toward the global median by the count of
 * live protocols the category has (weight n / (n + shrink_prior)), then clamped. A category
 * with no live protocol takes the global median. The result is a map by category name, plus the
 * global median every category falls back to.
 */
export function calibrateMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { byCategory: Map<string, { multiple: number; comps: number; raw: number | null }>; global: number } {
  const live = snapshot.protocols.filter((p) => !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const global = live.length > 0 ? median(live.map((p) => p.mcap_usd! / p.tvl_usd)) : 0.25;
  const byCat = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Other';
    const list = byCat.get(key);
    if (list) list.push(p.mcap_usd! / p.tvl_usd);
    else byCat.set(key, [p.mcap_usd! / p.tvl_usd]);
  }
  const out = new Map<string, { multiple: number; comps: number; raw: number | null }>();
  for (const [cat, ratios] of byCat) {
    const raw = median(ratios);
    const w = ratios.length / (ratios.length + model.shrink_prior);
    const shrunk = w * raw + (1 - w) * global;
    const multiple = Math.min(model.multiple_cap, Math.max(model.multiple_floor, shrunk));
    out.set(cat, { multiple, comps: ratios.length, raw });
  }
  return { byCategory: out, global };
}

/** The multiple one protocol's category carries, from the calibration. */
export function multipleFor(p: SnapshotProtocol, calibration: { byCategory: Map<string, { multiple: number; comps: number; raw: number | null }>; global: number }, model: ModelConstants = MODEL): { multiple: number; comps: number } {
  const hit = calibration.byCategory.get(p.category ?? 'Other');
  if (hit) return { multiple: hit.multiple, comps: hit.comps };
  const clamped = Math.min(model.multiple_cap, Math.max(model.multiple_floor, calibration.global));
  return { multiple: clamped, comps: 0 };
}

/** The four factors and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  calibration: { byCategory: Map<string, { multiple: number; comps: number; raw: number | null }>; global: number },
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; comps: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, comps } = multipleFor(protocol, calibration, model);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const base = protocol.tvl_usd * multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult));
  return { implied, multiple, comps, growthPct, growthMult, maturityMult, age };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const live = fitLive(snapshot);
  const liveClean = fitLive5(snapshot);
  const curve = fitSizeCurveOLS(liveClean);
  const { factors, global } = categoryFactors5(live, curve, snapshot);
  const liveRates = categoryLiveRates(snapshot);
  const oddsRows = oddsDataset(snapshot);
  const oddsModel = fitOdds4(oddsRows, snapshot.as_of, liveRates);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot,
  // but the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol below the watchlist floor, strongest TVL
  // first. Never a replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const boardProtocols = [...chosen.values()];
  // The bootstrap ranges: 200 resamples of the live comparables, refitting the
  // OLS clean curve and the factors each time, so every row carries the central
  // 90% of its implied value and its rank.
  const ranges = bootstrapRanges5(snapshot, boardProtocols, live, model);
  const scored = boardProtocols.map((p) => {
    const v = impliedValue3(p, snapshot.as_of, curve, factors, global, model);
    const odds = oddsOf4(p, snapshot.as_of, liveRates, oddsModel);
    const range = ranges.get(p.slug)!;
    const economics = extendFarmEconomics(farmEconomics(p, v.age, v.implied), v.age);
    const effectiveMultiple = p.tvl_usd > 0 ? round4((v.curveValue * v.factor) / p.tvl_usd) : 0;
    return { p, ...v, odds, range, economics, effectiveMultiple };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    odds: round4(s.odds),
    rank_low: s.range.rankLow,
    rank_high: s.range.rankHigh,
    implied_low: s.range.impliedLow,
    implied_high: s.range.impliedHigh,
    model: {
      multiple: s.effectiveMultiple,
      multiple_comps: s.comps,
      // Full precision, not rounded: the dashboard recomputes the implied value from these
      // two numbers, so rounding either of them would make the recompute disagree with the board.
      curve_value: s.curveValue,
      factor: s.factor,
      factor_comps: s.comps,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps10Text(s.p, s.age, s.economics),
    farm_economics: s.economics,
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The gas token a chain settles in, from the chain's own name; a chain the map does not name falls back to its own gas token. */
function gasToken(chain: string): string {
  const c = chain.toLowerCase();
  if (c === 'solana') return 'SOL';
  if (c === 'binance' || c === 'bsc' || c === 'bnb chain') return 'BNB';
  if (c === 'polygon') return 'POL';
  if (c === 'avalanche') return 'AVAX';
  if (c === 'tron') return 'TRX';
  if (c === 'sui') return 'SUI';
  if (c === 'aptos') return 'APT';
  if (c === 'near') return 'NEAR';
  if (c === 'cosmos') return 'ATOM';
  if (c === 'osmosis') return 'OSMO';
  if (c === 'bittensor') return 'TAO';
  if (c === 'stellar') return 'XLM';
  if (c === 'flare') return 'FLR';
  if (c === 'mantle') return 'MNT';
  if (c === 'berachain') return 'BERA';
  if (c === 'starknet') return 'ETH';
  return 'ETH';
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('basis trading')) return `Deposit $${capital} of USDC into ${name}'s basis vault on ${chain} and keep the position open.`;
  if (c.includes('governance')) return `Lock or delegate $${capital} of voting power through ${name} on ${chain} and vote once.`;
  if (c.includes('payment')) return `Pay $${capital} through ${name} on ${chain} for a real transfer or bill and keep the receipt.`;
  if (c.includes('cedefi')) return `Deposit $${capital} of USDC into ${name}'s CeDeFi vault on ${chain} and keep the shares.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC onto ${name} and make one swap or transfer in its app each week.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of
 * names. The gas step names the gas token of the protocol's own first chain.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasToken(chain);
  const action = actionFor(p, capital, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Keep $${gas === 'ETH' ? 5 : 3} of ${gas} in the wallet for gas on ${chain}, so a transaction never fails for fees.`,
      cost: `$${gas === 'ETH' ? 5 : 3} of ${gas} held for gas`,
      time: '5 minutes',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    odds: row.odds,
    rank_low: row.rank_low,
    rank_high: row.rank_high,
    implied_low: row.implied_low,
    implied_high: row.implied_high,
    multiple: row.model.multiple,
    multiple_comps: row.model.multiple_comps,
    curve_value: row.model.curve_value,
    factor: row.model.factor,
    factor_comps: row.model.factor_comps,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    farm_economics: row.farm_economics,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = fitLive(snapshot);
  const liveClean = fitLive5(snapshot);
  const curve = fitSizeCurveOLS(liveClean);
  const { factors, global } = categoryFactors5(live, curve, snapshot);
  const liveRowsList = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const oddsRows = oddsDataset(snapshot);
  const oddsValidation = evaluateOdds4(snapshot, oddsRows);
  const walkforward = walkForwardCurve5(snapshot, liveClean, live);
  const walkforwardRolling = rollingWalkForward5(snapshot, liveClean);
  const placebo = placeboTest5(snapshot);
  const ablation = ablationTest5(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: liveRowsList.length,
    protocol_count: snapshot.protocols.length,
    curve: {
      intercept: curve.intercept,
      slope: curve.slope,
      r2: curve.r2,
      residSd: curve.residSd,
      medianAbsResid: curve.medianAbsResid,
      n: curve.n,
      downweighted: curve.downweighted,
    },
    curve_points: liveClean.map((p) => [p.tvl_usd, p.mcap_usd] as [number, number]),
    curve_comps: liveClean.length,
    curve_excluded_categories: [...NON_CALIBRATING_CATEGORIES].sort(),
    factors: factors.map((f) => ({ category: f.category, factor: f.factor, comps: f.comps, rawLog: f.rawLog })),
    odds_validation: oddsValidation,
    walkforward: walkforward.map((w) => ({
      cutoff: w.cutoff,
      nTrain: w.nTrain,
      nTest: w.nTest,
      medianLogErr: w.medianLogErr,
      meanLogErr: w.meanLogErr,
      slope: w.slope,
    })),
    walkforward_rolling: {
      folds: walkforwardRolling.folds.map((f) => ({
        cut: f.cut,
        nTrain: f.nTrain,
        nTest: f.nTest,
        medianLogErr: f.medianLogErr,
        meanLogErr: f.meanLogErr,
      })),
      pooledMedianLogErr: walkforwardRolling.pooledMedianLogErr,
      pooledMeanLogErr: walkforwardRolling.pooledMeanLogErr,
      pooledMedianLogErrCurveFactor: walkforwardRolling.pooledMedianLogErrCurveFactor,
      nErrs: walkforwardRolling.nErrs,
      nDated: walkforwardRolling.nDated,
    },
    placebo,
    ablation,
    watchlist_slugs: snapshot.watchlist,
    rows: board.map(radarRow),
    live: liveRowsList,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
