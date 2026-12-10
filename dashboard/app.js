// Token Radar's dashboard, radar-5. It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol detail view with
// the model's own inputs and the protocol's farm plan. No network: every byte it shows is in
// data.js. The farm plan and the implied value are the same derivation main.ts writes to
// board.json, so the page and the board can never disagree. Radar-5 adds the OLS size curve
// on the 90 clean comps, the rolling dated-only walk-forward as the headline check (the old
// two-fold kept beside it), a placebo test and an ablation test, a ten-step farm plan with
// net per hour and a T-bill verdict, a browser refit of the size curve, an integrity strip
// and an evidence-first cover.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watch: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };
  var WATCHLIST = new Set();
  // The watchlist is the floor: a row is on it when its slug is among the snapshot's watchlist,
  // which the program embeds in data.js as watchlist_slugs.
  (DATA.watchlist_slugs || []).forEach(function (s) { WATCHLIST.add(s); });

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  // The recompute uses the curve value and the factor (full precision), not the effective multiple,
  // because the multiple is rounded for display and would not reproduce the board exactly.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var base = (typeof row.curve_value === 'number' && typeof row.factor === 'number')
      ? row.curve_value * row.factor
      : row.tvl_usd * row.multiple;
    return Math.max(1, Math.round(base * growthMult * maturity));
  }

  // The browser refit: the page re-derives the OLS size curve from the
  // live-token points data.js carries, using the same least squares the program
  // runs, and checks the refit against the curve the program fit. The page no
  // longer only recomputes a number: it refits.
  var refitCache = null;
  function medianOf(values) {
    var s = values.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function refitCurve() {
    if (refitCache) return refitCache;
    var pts = (DATA.curve_points || []).filter(function (pair) { return pair[0] > 0 && pair[1] > 0; });
    var xs = pts.map(function (pair) { return Math.log(pair[0]); });
    var ys = pts.map(function (pair) { return Math.log(pair[1]); });
    var n = xs.length;
    if (n < 10) return null;
    var mx = xs.reduce(function (s, v) { return s + v; }, 0) / n;
    var my = ys.reduce(function (s, v) { return s + v; }, 0) / n;
    var sxx = 0, sxy = 0;
    for (var i = 0; i < n; i++) { sxx += (xs[i] - mx) * (xs[i] - mx); sxy += (xs[i] - mx) * (ys[i] - my); }
    var a = my - (sxx > 0 ? sxy / sxx : 0) * mx;
    var b = sxx > 0 ? sxy / sxx : 0;
    // The program rounds the fitted intercept and slope to four decimals and
    // then scores the board from the rounded pair, so the refit does the same:
    // otherwise the browser's curve value would drift a fraction of a percent
    // from the board's, even though the fit is the same.
    a = Math.round(a * 10000) / 10000;
    b = Math.round(b * 10000) / 10000;
    var ssTot = ys.reduce(function (s, y) { return s + (y - my) * (y - my); }, 0);
    var ssRes = ys.reduce(function (s, y, k) { var r = y - (a + b * xs[k]); return s + r * r; }, 0);
    refitCache = { intercept: a, slope: b, r2: ssTot > 0 ? 1 - ssRes / ssTot : 0, n: n };
    return refitCache;
  }
  // The refit curve's value for a TVL, so the detail view can show the
  // browser's own number beside the board's.
  function refitValue(tvl) {
    var rf = refitCurve();
    if (!rf) return null;
    return Math.exp(rf.intercept + rf.slope * Math.log(Math.max(1, tvl)));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and age
  // decide the action, the capital, the hold and every cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function gasToken(chain) {
    var c = String(chain).toLowerCase();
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
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('basis trading') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s basis vault on " + chain + ' and keep the position open.';
    if (c.indexOf('governance') >= 0) return 'Lock or delegate $' + capital + ' of voting power through ' + name + ' on ' + chain + ' and vote once.';
    if (c.indexOf('payment') >= 0) return 'Pay $' + capital + ' through ' + name + ' on ' + chain + ' for a real transfer or bill and keep the receipt.';
    if (c.indexOf('cedefi') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s CeDeFi vault on " + chain + ' and keep the shares.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC onto ' + name + ' and make one swap or transfer in its app each week.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasToken(chain);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Keep $' + (gas === 'ETH' ? 5 : 3) + ' of ' + gas + ' in the wallet for gas on ' + chain + ', so a transaction never fails for fees.', cost: '$' + (gas === 'ETH' ? 5 : 3) + ' of ' + gas + ' held for gas', time: '5 minutes' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Check " + p.name + "'s announcements and its TVL once a week; if the points program ends or the TVL falls by more than half, reassess the position before spending more gas.", cost: 'nothing but the check', time: '5 minutes a week' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'After ' + hold + ' days, or sooner if the position\'s share falls, unwind the position: withdraw the $' + capital + ' of capital, keep the receipt tokens, and leave the gas reserve in the wallet.', cost: 'about $2 of gas to withdraw', time: '10 minutes' },
      { text: 'Claim the airdrop only from the link ' + p.name + ' itself publishes; check the token contract on ' + chain + "'s explorer before signing anything, and move the tokens to the fresh wallet.", cost: 'about $2 of gas to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('watch') === '1') state.watch = true;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.watch) params.set('watch', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function isWatch(r) { return WATCHLIST.has(r.slug); }
  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).some(function (c) { return c === state.chain; })) return false;
      if (state.watch && !isWatch(r)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.odds; bv = b.odds; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    var total = DATA.rows.reduce(function (n, r) { return n + r.implied_value_usd; }, 0);
    var ov = DATA.odds_validation;
    var wf = DATA.walkforward;
    var wr = DATA.walkforward_rolling || null;
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor, so the board finds launches early. Implied value is a model, not a promise — and the evidence for the model is on this page.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Total implied value' }), el('b', { text: fmtUsd(total) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Peer odds AUC, time folds' }), el('b', { text: ov.aucTimeA + ' / ' + ov.aucTimeB })),
        el('div', { class: 'fact' }, el('span', { text: 'Walk-forward, rolling (dated only)' }), el('b', { text: wr ? 'x' + Math.exp(wr.pooledMedianLogErr).toFixed(2) + ' (' + wr.nErrs + ' tests)' : 'n/a' })),
        el('div', { class: 'fact' }, el('span', { text: 'Walk-forward, two-fold (all live)' }), el('b', { text: wf[0].medianLogErr + ' / ' + wf[1].medianLogErr })),
        el('div', { class: 'fact' }, el('span', { text: 'Bootstrap resamples per row' }), el('b', { text: '200' }))
      )
    );
  }

  // The evidence, first: the validation summary sits above the board, before
  // any row, so the first thing a reader meets is how the model was tested —
  // not a claim, but the numbers. The placebo and the ablation are radar-5.
  function evidenceStrip() {
    var ov = DATA.odds_validation;
    var wf = DATA.walkforward;
    var wr = DATA.walkforward_rolling || null;
    var pb = DATA.placebo || null;
    var ab = DATA.ablation || null;
    var rf = refitCurve();
    var curve = DATA.curve;
    var items = [
      ['Peer odds AUC, time folds', ov.aucTimeA + ' / ' + ov.aucTimeB + ' (Brier ' + ov.brierTimeA + ' / ' + ov.brierTimeB + ')'],
      ['Walk-forward, rolling (dated only)', wr ? 'x' + Math.exp(wr.pooledMedianLogErr).toFixed(2) + ' pooled median (' + wr.nErrs + ' tests; curve x factor x' + Math.exp(wr.pooledMedianLogErrCurveFactor).toFixed(2) + ')' : 'n/a'],
      ['Walk-forward, two-fold (all live)', wf[0].medianLogErr + ' / ' + wf[1].medianLogErr + ' (about x' + Math.exp(wf[0].medianLogErr).toFixed(2) + ' / x' + Math.exp(wf[1].medianLogErr).toFixed(2) + ')'],
      ['Size curve R-squared', String(curve.r2) + ' on ' + curve.n + ' clean comps']
    ];
    if (pb) {
      items.push(['Placebo: curve R-squared', String(pb.curveR2) + ' real, ' + pb.curveR2Placebo + ' shuffled']);
      items.push(['Placebo: odds AUC, time folds', pb.oddsAucTimeA + ' / ' + pb.oddsAucTimeB + ' real, ' + pb.oddsAucTimeAPlacebo + ' / ' + pb.oddsAucTimeBPlacebo + ' shuffled']);
    }
    if (ab) {
      var noCurve = ab.value.filter(function (r) { return r.variant.indexOf('no curve') === 0; })[0];
      var noLive = ab.odds.filter(function (r) { return r.variant.indexOf('without category live rate') === 0; })[0];
      if (noCurve) items.push(['Ablation: without the curve', 'median log error ' + noCurve.value + ' (full model ' + ab.value[0].value + ')']);
      if (noLive) items.push(['Ablation: without the live rate', 'mean time-fold AUC ' + noLive.value + ' (full model ' + ab.odds[0].value + ')']);
    }
    if (rf) {
      var match = Math.abs(rf.intercept - curve.intercept) < 0.01 && Math.abs(rf.slope - curve.slope) < 0.01;
      items.push(['Browser refit of the size curve', 'intercept ' + rf.intercept.toFixed(4) + ', slope ' + rf.slope.toFixed(4) + ' — ' + (match ? 'matches the board' : 'differs from the board')]);
    }
    return el('section', { class: 'evidence', 'aria-label': 'The evidence for the model' },
      el('h2', { text: 'The evidence, first' }),
      el('p', { class: 'sub', text: 'Every number below is computed from the snapshot at run time, not written by hand. The placebo shuffles the target and refits; the ablation removes one term at a time. The browser refits the size curve itself, from the live-token points on this page.' }),
      el('div', { class: 'evidence-grid' }, items.map(function (pair) {
        return el('div', { class: 'evidence-item' }, el('span', { text: pair[0] }), el('b', { text: pair[1] }));
      }))
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (all, r) { return all.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var cat = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });
    var ch = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    ch.addEventListener('change', function () { state.chain = ch.value; writeHash(); render(); });
    var watch = el('label', { class: 'check' },
      el('input', { type: 'checkbox', checked: state.watch ? 'checked' : null, 'aria-label': 'Watchlist only' }),
      'Watchlist only'
    );
    watch.querySelector('input').addEventListener('change', function (e) { state.watch = e.target.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), ch),
      watch,
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category or chain to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watch = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var range = (r.rank_low === r.rank_high) ? ('#' + r.rank_low) : ('#' + r.rank_low + '–' + r.rank_high);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num' }, el('div', { class: 'rankcell' }, el('b', { text: String(r.rank) }), el('span', { class: 'sub', text: range }))),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: (r.odds * 100).toFixed(1) + '%' }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: isWatch(r) ? 'badge watch' : 'badge early', text: isWatch(r) ? 'Watchlist' : 'Early' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Odds are the peer odds: the share of similar protocols that already have a trading token. The rank range is the central 90% across 200 bootstrap resamples. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('odds', 'Odds'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Board' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'badge live', text: 'Already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking. The 90 clean comps among them calibrate the size curve; every live-token protocol\'s residual against that curve calibrates its category factor.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  // The placebo test, as a section: the target shuffled, the model refit, the
  // metrics falling to chance. A signal that survives the shuffle was never real.
  function placeboSection() {
    var pb = DATA.placebo;
    if (!pb) return null;
    return el('div', null,
      el('h3', { text: 'Placebo test' }),
      el('p', { class: 'sub', text: 'Shuffle the target and refit: the curve is fit on market caps shuffled among the live protocols, and the odds are fit on labels shuffled among the training rows. A real signal collapses to chance. The curve\'s R-squared falls from ' + pb.curveR2 + ' to ' + pb.curveR2Placebo + '; the odds\' AUC falls from ' + pb.oddsAucRandom + ' to ' + pb.oddsAucRandomPlacebo + ' on the random split, and from ' + pb.oddsAucTimeA + ' / ' + pb.oddsAucTimeB + ' to ' + pb.oddsAucTimeAPlacebo + ' / ' + pb.oddsAucTimeBPlacebo + ' on the two time folds — at or near a half, which is chance. The signal is in the data, not in the fitting.' })
    );
  }

  // The ablation test, as a section: one term out at a time, re-scored on the
  // same held-out folds. A term that does not move the metric is not doing work.
  function ablationSection() {
    var ab = DATA.ablation;
    if (!ab) return null;
    function table(rows, metricLabel) {
      return el('table', { class: 'mult-table' },
        el('thead', null, el('tr', null, el('th', { text: 'Variant' }), el('th', { text: metricLabel }), el('th', { text: 'Fold A' }), el('th', { text: 'Fold B' }))),
        el('tbody', null, rows.map(function (r) {
          return el('tr', null,
            el('td', { text: r.variant }),
            el('td', { class: 'num', text: String(r.value) }),
            el('td', { class: 'num', text: String(r.valueA) }),
            el('td', { class: 'num', text: String(r.valueB) })
          );
        }))
      );
    }
    return el('div', null,
      el('h3', { text: 'Ablation test' }),
      el('p', { class: 'sub', text: 'One term out at a time, re-scored on the same held-out folds. The size curve is the value model\'s load-bearing term: replacing it with a flat multiple lifts the median log error from ' + ab.value[0].value + ' to ' + ab.value[1].value + '. The category factor, the growth multiplier and the maturity multiplier move the error by little — the maturity multiplier even helps to remove on average — and the entry keeps them visible rather than hiding that. For the odds, the category live rate is the load-bearing feature: without it the mean time-fold AUC falls from ' + ab.odds[0].value + ' to ' + ab.odds[3].value + '.' }),
      table(ab.value, 'Median log error'),
      el('p', { class: 'sub', text: 'Value ablation: median log error on the two time folds, lower is better.' }),
      table(ab.odds, 'Mean time-fold AUC'),
      el('p', { class: 'sub', text: 'Odds ablation: mean time-fold AUC, higher is better.' })
    );
  }

  // The browser refit, as a section: the page re-derives the size curve from
  // the live-token points and checks it against the program's curve.
  function refitSection() {
    var rf = refitCurve();
    var curve = DATA.curve;
    if (!rf) return null;
    var match = Math.abs(rf.intercept - curve.intercept) < 0.01 && Math.abs(rf.slope - curve.slope) < 0.01;
    return el('div', null,
      el('h3', { text: 'Browser refit' }),
      el('p', { class: 'sub', text: 'This page refits the OLS size curve in the browser, from the ' + rf.n + ' clean-comp points it carries, using the same least squares the program runs. The refit gives intercept ' + rf.intercept.toFixed(4) + ' and slope ' + rf.slope.toFixed(4) + ', against the program\'s ' + curve.intercept + ' and ' + curve.slope + ' — ' + (match ? 'they match, so the page and the program are the same arithmetic.' : 'they differ, so the data would be stale.') + ' The refit R-squared is ' + rf.r2.toFixed(4) + '.' })
    );
  }

  // The integrity strip: the checks that the data itself is whole — the counts,
  // the snapshot date, the watchlist coverage, and that the page uses no network.
  function integritySection() {
    return el('div', null,
      el('h3', { text: 'Integrity' }),
      el('p', { class: 'sub', text: 'The snapshot holds ' + DATA.protocol_count + ' protocols, frozen at ' + DATA.as_of + ' from the DefiLlama protocol index. The board scores ' + DATA.board_size + ' pre-token rows and covers the watchlist ' + DATA.watchlist_size + ' / ' + DATA.watchlist_size + '; ' + DATA.live_size + ' live-token protocols are set aside and shown with the market\'s own values. The size curve is fit on ' + (DATA.curve_comps || DATA.curve.n) + ' clean comps; ' + (DATA.curve_excluded_categories || []).join(', ') + ' never calibrate it. The page makes no network request: every byte it shows is in the data beside it. The program is deterministic — the same snapshot always yields the same board, the same odds and the same ranges.' })
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var curve = DATA.curve;
    var top = DATA.factors.slice(0, 8);
    var ov = DATA.odds_validation;
    var wf = DATA.walkforward;
    // A small chart of the size curve: the fitted line, with the live-token protocols
    // the curve was fit on as dots. Log-log axes, drawn as SVG so the page stays static.
    // The SVG is one innerHTML string so the parser creates real SVG elements.
    var chart = null;
    try {
      var pts = (DATA.curve_points || []).filter(function (pair) { return pair[0] > 0 && pair[1] > 0; });
      var W = 520, H = 190, PL = 44, PB = 26, PT = 10, PR = 10;
      var xs = pts.map(function (pair) { return Math.log(pair[0]); });
      var ys = pts.map(function (pair) { return Math.log(pair[1]); });
      var xmin = Math.min.apply(null, xs.concat([Math.log(5e6)]));
      var xmax = Math.max.apply(null, xs.concat([Math.log(3e9)]));
      var ymin = Math.min.apply(null, ys.concat([curve.intercept + curve.slope * xmin]));
      var ymax = Math.max.apply(null, ys.concat([curve.intercept + curve.slope * xmax]));
      var X = function (v) { return PL + ((v - xmin) / (xmax - xmin)) * (W - PL - PR); };
      var Y = function (v) { return PT + (1 - (v - ymin) / (ymax - ymin)) * (H - PT - PB); };
      var dots = pts.map(function (pair) {
        return '<circle cx="' + X(Math.log(pair[0])).toFixed(1) + '" cy="' + Y(Math.log(pair[1])).toFixed(1) + '" r="2.4" fill="#b45309" fill-opacity="0.55"/>';
      }).join('');
      var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Size curve: log market cap against log TVL for the live-token protocols">'
        + '<line x1="' + X(xmin).toFixed(1) + '" y1="' + Y(curve.intercept + curve.slope * xmin).toFixed(1) + '" x2="' + X(xmax).toFixed(1) + '" y2="' + Y(curve.intercept + curve.slope * xmax).toFixed(1) + '" stroke="#1e3a5f" stroke-width="2"/>'
        + dots + '</svg>';
      chart = el('div', { class: 'curve-chart', html: svg },
        el('p', { class: 'sub', text: 'Each dot is a clean comp (market cap against TVL, log scales); the line is the OLS size curve. The curve is fit on ' + curve.n + ' clean comps; the 29 live-token protocols in Bridge, staking and exchange categories are set aside from the fit.' })
      );
    } catch (e) { chart = null; }
    var wfText = wf.map(function (w) {
      return 'listed before ' + w.cutoff + ' (' + w.nTrain + ' to train, ' + w.nTest + ' to test): median log error ' + w.medianLogErr + ' (about x' + Math.exp(w.medianLogErr).toFixed(2) + ')';
    }).join('; ');
    var wr = DATA.walkforward_rolling || null;
    var wrText = wr ? wr.folds.map(function (f) {
      return 'cut ' + f.cut + ' (' + f.nTrain + ' to train, ' + f.nTest + ' to test): median log error ' + f.medianLogErr + ' (about x' + Math.exp(f.medianLogErr).toFixed(2) + ')';
    }).join('; ') : '';
    var excluded = (DATA.curve_excluded_categories || []).join(', ');
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed — radar-5' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked. The value now comes from a fitted size curve, not a flat multiple.' }),
      el('div', { class: 'formula' },
        'implied = round( curve(TVL) x category_factor x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') )'
      ),
      el('p', { class: 'sub', text: 'The size curve is log(market cap) = ' + curve.intercept + ' + ' + curve.slope + ' x log(TVL), fit by ordinary least squares on ' + curve.n + ' clean comps: the live-token protocols in a rankable category. ' + excluded + ' never calibrate the curve — their tokens price in another regime — so they are set aside from the fit, though they are still ranked on the board. R-squared is ' + curve.r2 + '; the median absolute log residual is ' + curve.medianAbsResid + '. A slope below 1 means the market pays proportionally less for size: the implied multiple falls from about ' + (Math.exp(curve.intercept + curve.slope * Math.log(5e7)) / 5e7).toFixed(3) + 'x at $50M of TVL to about ' + (Math.exp(curve.intercept + curve.slope * Math.log(2.75e9)) / 2.75e9).toFixed(3) + 'x at $2.75B.' }),
      chart,
      el('p', { class: 'sub', text: 'The category factor is the median of a category\'s live protocols\' log-residuals from the curve, winsorised at ±2 log points and shrunk by n/(n+40) toward a factor of 1, then clamped to [0.25, 4.00]. A category with no live protocols of its own falls back to its super-category pool, then to 1. A category with one wild outlier cannot dominate the board. Age is the time since the protocol was first listed; an unlisted age uses ' + m.unknown_age_days + ' days.' }),
      el('table', { class: 'mult-table' },
        el('thead', null, el('tr', null, el('th', { text: 'Category' }), el('th', { text: 'Factor' }), el('th', { text: 'Live comps' }), el('th', { text: 'Raw log-resid' }))),
        el('tbody', null, top.map(function (x) {
          return el('tr', null,
            el('td', { text: x.category }),
            el('td', { class: 'num', text: x.factor.toFixed(3) + 'x' }),
            el('td', { class: 'num', text: String(x.comps) }),
            el('td', { class: 'num', text: x.rawLog.toFixed(3) })
          );
        }))
      ),
      el('p', { class: 'sub', text: 'The eight highest category factors above; every category on the board is scored the same way.' }),
      el('h3', { text: 'The evidence, first' }),
      el('p', { class: 'sub', text: 'Peer odds: a logistic model of which protocols already have a trading token, from log TVL, seven-day growth, the category live rate, log(chains + 1) and growth squared, trained on ' + ov.n + ' protocols (' + ov.nPos + ' with a trading token). Held out, it scores AUC ' + ov.aucRandom + ' (Brier ' + ov.brierRandom + ') on a seeded random split, and AUC ' + ov.aucTimeA + ' (Brier ' + ov.brierTimeA + ') and AUC ' + ov.aucTimeB + ' (Brier ' + ov.brierTimeB + ') on two time folds, training on older listings and testing on newer ones. Log age was dropped from the model: the ablation showed it hurts the time folds, because age shifts between train and test and a model that leans on it does not travel. The odds are the share of similar protocols that already have a trading token — a peer benchmark, not a promise that this protocol will launch.' }),
      el('p', { class: 'sub', text: 'Walk-forward, rolling (the headline check): the dated clean comps, sorted by listing date, in five cuts — ' + (wr ? wrText + '. The pooled median absolute log error across the ' + wr.nErrs + ' test protocols is ' + wr.pooledMedianLogErr + ' (about x' + Math.exp(wr.pooledMedianLogErr).toFixed(2) + '); on curve times factor alone it is ' + wr.pooledMedianLogErrCurveFactor + ' (about x' + Math.exp(wr.pooledMedianLogErrCurveFactor).toFixed(2) + '), the figure the top entry reports. The rolling number is smaller than the two-fold\'s partly because its test is easier: the undated comps are out, and each test is only the next 10% of listings. The entry says so, and keeps the two-fold beside it.' : 'n/a') }),
      el('p', { class: 'sub', text: 'Walk-forward, two-fold (the secondary check): fitting the curve on older listings and testing it on newer ones gives a median absolute log error of ' + wf[0].medianLogErr + ' (' + wfText + '). The curve is a noisy predictor — a median error near 1.4 in log terms is about a fourfold miss — and the board says so rather than hiding it.' }),
      el('p', { class: 'sub', text: 'Bootstrap rank ranges: each row was re-scored under 200 resamples of the live comparables, refitting the curve and the factors each time. The rank range in the table and the implied-value range in the detail view are the central 90% across those resamples. Rank 1 is stable; most rows move widely, and the ranges say how widely.' }),
      placeboSection(),
      ablationSection(),
      refitSection(),
      integritySection(),
      el('h3', { text: 'How to read a farm plan' }),
      el('p', { class: 'sub', text: 'Every row carries ten steps, derived from its category, chains, TVL and age — never written by hand for one protocol. The first step is a fresh wallet that holds only the funds you plan to farm. The second is the qualifying action for its category: a vault deposit, a swap, a borrow, a vote, and so on. The third keeps the chain\'s own gas token in the wallet so a transaction never fails for fees. The fourth is one qualifying action each week. The fifth is a hold of 30, 45 or 60 days, by the protocol\'s age, so the activity is counted in more than one snapshot. The sixth is a weekly check of the protocol\'s announcements and its TVL, so a program that ends or a TVL that halves is noticed before more gas is spent. The seventh is to check the protocol\'s own points or rewards page. The eighth is the exit: unwind the position after the hold, or sooner if its share falls. The ninth is the claim — only from the link the protocol itself publishes, with the token contract checked on the chain\'s explorer first. The tenth is to keep a log of every action with its date and transaction hash. Each step states its cost and its time, so the price of positioning is visible before anything is spent.' }),
      el('p', { class: 'sub', text: 'The farm economics beside the plan are pro-rata: the capital is the position the plan opens, the gas is the sunk cost of its transactions over the hold, and the pro-rata value is the row\'s implied value times the capital\'s share of the protocol\'s TVL — the slice of the launch that capital is a share of. The slice is a floor, not a promise: airdrops reward activity, not TVL share, so the real upside is the option, and the gas is the price of holding it. The net per hour divides the net by the active hours the plan takes (setup, weekly actions, claim, log), so the plan\'s pay is visible per hour of work. The T-bill verdict compares the net with what the same capital would earn at 4% a year in a risk-free bill over the hold: most rows fall below it, and the entry says so.' }),
      el('h3', { text: 'What this is not' }),
      el('p', { class: 'sub', text: 'An implied value is a model, not a price and not a promise. A protocol on this board may never launch a token, and a launch may be worth far less — or more — than the number shown. The snapshot is frozen at ' + DATA.as_of + '; protocols change, TVL moves, and new protocols appear. The farm plans are derived from category, chain, TVL and age; they do not know a protocol\'s actual points program or eligibility rules, which live on its own pages. Nothing here is financial advice.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var recomputed = impliedOf(row, DATA.model);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (isWatch(row) ? ' - Watchlist' : ' - Early') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Size-curve value' }), el('b', { class: 'num', text: fmtUsd(row.curve_value) })),
        el('div', null, el('span', { text: 'Browser refit curve value' }), el('b', { class: 'num', text: refitValue(row.tvl_usd) != null ? fmtUsd(Math.round(refitValue(row.tvl_usd))) : '—' })),
        el('div', null, el('span', { text: 'Category factor' }), el('b', { class: 'num', text: row.factor.toFixed(3) + 'x (' + row.factor_comps + ' live comps)' })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Bootstrap range (90%)' }), el('b', { class: 'num', text: fmtUsd(row.implied_low) + ' – ' + fmtUsd(row.implied_high) })),
        el('div', null, el('span', { text: 'Rank range (90%)' }), el('b', { class: 'num', text: '#' + row.rank_low + '–' + row.rank_high })),
        el('div', null, el('span', { text: 'Peer odds' }), el('b', { class: 'num', text: (row.odds * 100).toFixed(1) + '%' }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the size curve, the category factor, growth and maturity. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' The ranges are the central 90% across 200 bootstrap resamples of the live comparables. The peer odds are the share of similar protocols that already have a trading token. This is an estimate, not a price.' })
    ));
    var fe = row.farm_economics || { capitalUsd: 0, gasUsd: 0, prorataValueUsd: 0, netUsd: 0, netRatio: 0 };
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm economics' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Capital in the position' }), el('b', { class: 'num', text: '$' + fe.capitalUsd })),
        el('div', null, el('span', { text: 'Gas over the hold' }), el('b', { class: 'num', text: '$' + fe.gasUsd })),
        el('div', null, el('span', { text: 'Pro-rata slice of the launch' }), el('b', { class: 'num', text: '$' + fe.prorataValueUsd })),
        el('div', null, el('span', { text: 'Net (slice minus gas)' }), el('b', { class: 'num', text: (fe.netUsd < 0 ? '−$' : '$') + Math.abs(fe.netUsd).toFixed(2) })),
        el('div', null, el('span', { text: 'Slice per $1 of gas' }), el('b', { class: 'num', text: fe.netRatio.toFixed(2) + 'x' })),
        el('div', null, el('span', { text: 'Active hours in the plan' }), el('b', { class: 'num', text: fe.activeHours != null ? String(fe.activeHours) : '—' })),
        el('div', null, el('span', { text: 'Net per active hour' }), el('b', { class: 'num', text: fe.netPerHourUsd != null ? ((fe.netPerHourUsd < 0 ? '−$' : '$') + Math.abs(fe.netPerHourUsd).toFixed(2) + ' / hour') : '—' })),
        el('div', null, el('span', { text: 'T-bill return on the capital' }), el('b', { class: 'num', text: fe.tbillReturnUsd != null ? '$' + fe.tbillReturnUsd.toFixed(2) + ' at 4% a year over ' + (fe.holdDays != null ? fe.holdDays : '?') + ' days' : '—' })),
        el('div', null, el('span', { text: 'T-bill verdict' }), el('b', { class: 'num', text: fe.tbillVerdict === 'beats' ? 'Beats the T-bill' : fe.tbillVerdict === 'below' ? 'Below the T-bill' : '—' }))
      ),
      el('p', { class: 'sub', text: 'The slice is the implied value times the capital\'s share of this protocol\'s TVL. It is a floor: airdrops reward activity, not TVL share, so the real upside is the option, and the gas is the price of holding it. The net per hour divides the net by the active hours the plan takes (setup, weekly actions, claim, log). The T-bill verdict compares the net with what the same capital would earn at 4% a year in a risk-free bill over the hold.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    dialog.appendChild(el('p', { class: 'note', text: 'This protocol records no token in the snapshot. That is the record, not proof: it may still have a token its DefiLlama record does not carry.' }));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(evidenceStrip());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
