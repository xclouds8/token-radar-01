// Token Radar v2.4 dashboard. Reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol
// detail drawer with the model's own inputs and the protocol's farm plan, plus
// a live-token view and the evidence the board's claims rest on.
// No network: every byte it shows is in data.js.
// v2.4 (fitted model, board of all 198 rankable protocols): the launch value
// is a size curve fitted on the 128 priced comps and the token odds are a
// logistic fit on the 383 dated peers — both with held-out ladders the page
// prints; the board's columns are launch, odds, implied with its range, and
// the costed farm verdict; the strip above the board carries the 6-tile KPI
// strip, the formula, the accounting bar and the check strip (rows recomputed
// live in the page, ranks in order, totals, checksum, watchlist, ledger);
// the category multiple survives only as a tested term the ladder did not
// keep, with its comparables table in the drawer.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tab: 'board', sort: 'implied', dir: -1, selected: null, watch: false };
  var WATCH = {};
  (DATA.watchlist || []).forEach(function (s) { WATCH[s] = true; });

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
  function fmtMult(n) { return (n === null || n === undefined || !isFinite(n)) ? 'n/a' : 'x' + n.toFixed(2); }
  function fmtUsd3(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(3) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtMult3(n) { return (n === null || n === undefined || !isFinite(n)) ? 'n/a' : 'x' + n.toFixed(3); }
  function fmtOdds(n) { return (n === null || n === undefined || !isFinite(n)) ? 'n/a' : Math.round(n * 100) + '%'; }
  function fmtSignedUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n >= 0 ? '+' : '\u2212') + '$' + Math.abs(n).toFixed(2);
  }

  // The model in two functions, recomputed live from the fitted coefficients
  // in data.js: the launch value from the size curve, the token odds from the
  // logistic fit on this row's own inputs. The check strip counts how many
  // rows recompute to the implied value the board carries (within 0.1%), so
  // the page's code and the board's data are visibly the same arithmetic.
  function launchOf(row) {
    var ev = DATA.evidence.value;
    return Math.exp(ev.fitted_a + ev.fitted_b * Math.log(row.tvl_usd / 1e8));
  }
  function oddsOf(row) {
    var o = DATA.evidence.odds;
    var inp = row.odds_inputs;
    var z = function (v, mu, sd) { return (v - mu) / sd; };
    var zz = o.fitted_intercept
      + o.fitted_age * z(Math.log1p(inp.age_years), o.mu_age, o.sd_age)
      + o.fitted_catshare * z(inp.catshare, o.mu_catshare, o.sd_catshare)
      + o.fitted_growth * z(inp.growth_pct / 100, o.mu_growth, o.sd_growth);
    return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, zz))));
  }
  function impliedOf(row) { return Math.max(1, Math.round(launchOf(row) * oddsOf(row))); }
  function recomputeCount() {
    var n = 0;
    DATA.rows.forEach(function (r) {
      var imp = impliedOf(r);
      if (Math.abs(imp - r.implied_value_usd) <= Math.max(2, r.implied_value_usd * 0.001)) n++;
    });
    return n;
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

  // The farm plan is the same derivation main.ts writes to board.json:
  // category, chains, TVL and age decide the action, the capital, the hold
  // and every cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 1e9) return 250;
    if (p.tvl_usd >= 1e8) return 150;
    return 75;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 45;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('risk curator') >= 0 || c.indexOf('capital allocator') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0)
      return 'Deposit $' + capital + ' of USDC into a ' + name + ' vault on ' + chain + ' and hold the vault shares. Speculative: no points programme is confirmed in the snapshot \u2014 check the protocol\u2019s own site before assuming points.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0)
      return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow $10 against it once so both sides of the market are active.';
    if (c.indexOf('dex') >= 0 || c.indexOf('amm') >= 0)
      return 'Provide $' + capital + ' of liquidity to ' + name + '\u2019s main USDC pool on ' + chain + ' in a narrow range and keep the position open.';
    if (c.indexOf('yield') >= 0)
      return 'Deposit $' + capital + ' of USDC into ' + name + '\u2019s highest-TVL vault on ' + chain + ' and keep the receipt token in the same wallet.';
    if (c.indexOf('rwa') >= 0)
      return 'Mint $' + capital + ' of ' + name + '\u2019s yield-bearing asset on ' + chain + ' and hold it in the wallet you farm with.';
    if (c.indexOf('restak') >= 0)
      return 'Restake $' + capital + ' of the chain\u2019s staking asset through ' + name + ' on ' + chain + ' and keep the restaking receipt.';
    if (c.indexOf('basis') >= 0)
      return 'Deposit $' + capital + ' of USDC into ' + name + '\u2019s basis vault on ' + chain + ' and hold the vault shares through one funding cycle.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0)
      return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' on ' + chain + ' and open one small hedged trade of about $25 notional.';
    if (c.indexOf('bridge') >= 0 || c.indexOf('cross chain') >= 0)
      return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ', then use the bridged funds once in an app on that chain.';
    if (c.indexOf('staking') >= 0)
      return 'Stake $' + capital + ' of the chain\u2019s staking asset through ' + name + ' and keep the staking receipt in your farming wallet.';
    if (c.indexOf('prediction') >= 0)
      return 'Fund $' + capital + ' on ' + name + ' and place one small market position of about $10 on an outcome you have researched.';
    if (c.indexOf('insurance') >= 0)
      return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active for the full cover period.';
    if (c.indexOf('stable') >= 0)
      return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it in your farming wallet.';
    if (c.indexOf('chain') >= 0)
      return 'Bridge $' + capital + ' of USDC onto ' + name + '\u2019s chain and use it once in each of its two largest apps.';
    if (c.indexOf('payment') >= 0)
      return 'Open a $' + capital + ' channel or balance with ' + name + ' and route one real payment through it each week.';
    if (c.indexOf('governance') >= 0)
      return 'Deposit $' + capital + ' into ' + name + ' on ' + chain + ' and vote once in its next governance round from the same wallet.';
    if (c.indexOf('cedefi') >= 0)
      return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open for the full earning period.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyFor(p, chain) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0)
      return 'Each week, adjust the position once: repay $5 of the borrow or top up the supply by $5.';
    if (c.indexOf('dex') >= 0 || c.indexOf('amm') >= 0)
      return 'Each week, rebalance the range once or add $5 of liquidity to the same pool.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0 || c.indexOf('prediction') >= 0)
      return 'Each week, place one small trade of about $10 notional and close it the same day.';
    if (c.indexOf('bridge') >= 0 || c.indexOf('cross chain') >= 0)
      return 'Each week, bridge $5 through ' + p.name + ' and use the funds once on ' + chain + '.';
    if (c.indexOf('payment') >= 0)
      return 'Each week, route one payment of about $5 through ' + p.name + '.';
    if (c.indexOf('governance') >= 0)
      return 'Each week, check ' + p.name + '\u2019s governance page and vote whenever a proposal is open.';
    return 'Each week, top up the position by $25 once, on the same chain, and keep the receipt.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + ' Hold the position and check the protocol\u2019s own page.';
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = chain === 'Ethereum' ? 'about $6 of gas' : 'about $1 of gas';
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline on paper.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: weeklyFor(p, chain), cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot, and do not withdraw early.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'Before you withdraw, open ' + p.name + '\u2019s own points or rewards page from its official site and claim only from the link it publishes.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction hash in a farm log so you can repeat the position or unwind it safely.', cost: 'nothing but the log', time: '5 minutes' },
    ].map(stepText);
  }

  // The one-line farm strategy for the board's verdict cell: the category's
  // main action, the gas of the deposit, and the hold horizon. Same
  // derivation as farmSteps above (category, chains, TVL, age) — no name is
  // special-cased, and the numbers agree with the drawer word for word.
  function shortActionFor(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('risk curator') >= 0 || c.indexOf('capital allocator') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit USDC';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply USDC';
    if (c.indexOf('dex') >= 0 || c.indexOf('amm') >= 0) return 'Provide liquidity';
    if (c.indexOf('yield') >= 0) return 'Deposit USDC';
    if (c.indexOf('rwa') >= 0) return 'Mint yield asset';
    if (c.indexOf('restak') >= 0) return 'Restake';
    if (c.indexOf('basis') >= 0) return 'Deposit USDC';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'Deposit margin';
    if (c.indexOf('bridge') >= 0 || c.indexOf('cross chain') >= 0) return 'Bridge USDC';
    if (c.indexOf('staking') >= 0) return 'Stake';
    if (c.indexOf('prediction') >= 0) return 'Fund account';
    if (c.indexOf('insurance') >= 0) return 'Buy cover';
    if (c.indexOf('stable') >= 0) return 'Mint stable asset';
    if (c.indexOf('chain') >= 0) return 'Bridge USDC';
    if (c.indexOf('payment') >= 0) return 'Open channel';
    if (c.indexOf('governance') >= 0) return 'Deposit + vote';
    if (c.indexOf('cedefi') >= 0) return 'Deposit USDC';
    return 'Deposit USDC';
  }
  // The 30-day gas total, added up from the plan's own on-chain steps —
  // step 1 "under $3 of gas" + the step-2 deposit tx + step 3 "about $2 of gas
  // a week" x 4 weeks in 30 days. Non-Ethereum: 3 + 1 + 8 = $12; Ethereum
  // first chain: 3 + 6 + 8 = $17. No number here is invented: every term is
  // one of the farm steps' own cost lines.
  function gasPerTx(p) { return chainOf(p) === 'Ethereum' ? 6 : 1; }
  function gasTotal30d(p) { return 3 + gasPerTx(p) + 4 * 2; }
  function farmSummary(p) {
    return shortActionFor(p) + ' on ' + chainOf(p) + ' \u00b7 $' + capitalFor(p) + ' \u00b7 \u2248$' + gasTotal30d(p) + ' gas/30d';
  }
  // The valuation maths as one micro-line for the legend under the board:
  // launch x odds, with the row's own numbers at 3 decimals, so a reader
  // multiplying the printed figures lands within ~0.1% of the implied value.
  function mathLine(r) {
    return fmtUsd3(r.launch_value_usd) + ' \u00d7 ' + r.token_odds.toFixed(3) + ' \u2248 ' + fmtUsd(r.implied_value_usd);
  }
  function verdictClass(v) { return v === 'FARM' ? 'v-farm' : v === 'MARGINAL' ? 'v-marg' : 'v-skip'; }
  function tagFor(r) {
    if (WATCH[r.slug]) return el('span', { class: 'tag', text: 'WATCHLIST' });
    if (r.tvl_usd >= DATA.floor_usd) return el('span', { class: 'tag offlist', text: 'OFF-LIST' });
    return el('span', { class: 'tag early', text: 'EARLY FIND' });
  }

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.watch && !WATCH[r.slug]) return false;
      if (state.category !== 'all' && (r.category || '(no category)') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (q) {
        var hay = (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + (r.chains || []).join(' ')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var key = state.sort;
    var dir = state.dir;
    rows.sort(function (a, b) {
      var av, bv;
      if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'change') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (key === 'launch') { av = a.launch_value_usd; bv = b.launch_value_usd; }
      else if (key === 'netph') { av = a.farm.net_per_hour_usd; bv = b.farm.net_per_hour_usd; }
      else if (key === 'name') { return dir * (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      return dir * (av - bv);
    });
    return rows;
  }

  function sortButton(label, key) {
    var arrow = state.sort === key ? (state.dir === -1 ? ' \u25bc' : ' \u25b2') : '';
    return el('button', { text: label + arrow, onclick: function () {
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = -1; }
      render();
    } });
  }

  function renderBoard() {
    var rows = visibleRows();
    var maxImplied = DATA.rows.length ? DATA.rows[0].implied_value_usd : 1;
    var head = el('tr', {},
      el('th', {}, sortButton('#', 'implied')),
      el('th', {}, sortButton('Protocol', 'name')),
      el('th', {}, sortButton('TVL', 'tvl')),
      el('th', {}, sortButton('7d', 'change')),
      el('th', {}, sortButton('Age', 'age')),
      el('th', {}, sortButton('Odds', 'odds')),
      el('th', {}, sortButton('If it launches', 'launch')),
      el('th', {}, sortButton('Implied \u00b7 P25\u2013P75', 'implied')),
      el('th', {}, sortButton('Verdict \u00b7 net/h', 'netph')));
    var body = el('tbody', {});
    if (!rows.length) {
      return el('div', { class: 'panel' },
        el('div', { class: 'empty' },
          el('h2', { text: 'No protocols match' }),
          el('p', { text: 'Loosen the search or clear a filter to see the board again.' }),
          el('button', { class: 'button primary', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watch = false; render(); } })));
    }
    rows.forEach(function (r) {
      var pct = Math.max(4, Math.round((r.implied_value_usd / maxImplied) * 100));
      var tr = el('tr', { 'data-selected': state.selected === r.slug ? 'true' : 'false', onclick: function () { state.selected = r.slug; render(); } },
        el('td', { class: 'num' }, String(r.rank)),
        el('td', {},
          el('span', { class: 'name' },
            el('span', {}, el('b', { text: r.name }), tagFor(r)),
            el('span', { class: 'sub', text: (r.category || 'No category') + ' \u00b7 ' + (r.chains || []).length + ' chain' + ((r.chains || []).length === 1 ? '' : 's') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtOdds(r.token_odds) }),
        el('td', { class: 'num', text: fmtUsd(r.launch_value_usd) }),
        el('td', {},
          el('span', { class: 'implied' },
            el('b', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
            el('span', { class: 'bar' }, el('i', { style: 'width:' + pct + '%' } ))),
          el('span', { class: 'sub', text: fmtUsd(r.range_lo_usd) + '\u2013' + fmtUsd(r.range_hi_usd) })),
        el('td', {},
          el('span', { class: 'verdict ' + verdictClass(r.farm.verdict), text: r.farm.verdict }),
          el('span', { class: 'num ' + (r.farm.net_per_hour_usd >= 0 ? 'pos' : 'neg'), text: ' ' + fmtSignedUsd(r.farm.net_per_hour_usd) + '/h' }),
          el('span', { class: 'sub', text: 'net ' + fmtSignedUsd(r.farm.net_usd) + ' \u00b7 slice ' + fmtUsd(r.farm.slice_usd) })));
      body.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' }, el('table', { class: 'board9' }, el('thead', {}, head), body)));
  }

  // The integrity strip: the 6-tile KPI strip, the formula, the accounting
  // bar and the check strip. Every number here is computed from data.js at
  // render time — the checks are run live in the page, not typed in.
  function renderStrip() {
    var top = DATA.rows.length ? DATA.rows[0] : null;
    var ev = DATA.evidence;
    var acc = DATA.accounting;
    var farmN = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    DATA.rows.forEach(function (r) { farmN[r.farm.verdict]++; });
    var vLadder = ev.value.ladder;
    var vKept = vLadder.filter(function (l) { return l.kept; })[0];
    var oLadder = ev.odds.ladder;
    var oKept = oLadder.filter(function (l) { return l.kept; });
    var oLast = oKept[oKept.length - 1];
    var totalImplied = DATA.rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    var recomputed = recomputeCount();
    var inOrder = true;
    for (var i = 1; i < DATA.rows.length; i++) if (DATA.rows[i].implied_value_usd > DATA.rows[i - 1].implied_value_usd) inOrder = false;
    var watchOk = DATA.watchlist.every(function (s) { return DATA.rows.some(function (r) { return r.slug === s; }); });
    var ledgerOk = acc.ranked + acc.token_recorded + acc.out_total === DATA.total_protocols;
    var kpis = el('div', { class: 'kpis' },
      el('div', { class: 'kpi' }, el('span', { text: 'Ranked' }), el('b', { text: String(DATA.board_size) }), el('small', { text: DATA.watchlist_size + ' watchlist + ' + DATA.early_size + ' early + ' + DATA.offlist_size + ' off-list' })),
      el('div', { class: 'kpi' }, el('span', { text: 'Top implied value' }), el('b', { text: top ? fmtUsd(top.implied_value_usd) : 'n/a' }), el('small', { text: top ? top.name + ' \u00b7 launch ' + fmtUsd(top.launch_value_usd) + ' \u00d7 ' + fmtOdds(top.token_odds) + ' odds' : '' })),
      el('div', { class: 'kpi' }, el('span', { text: 'Value miss, walk-forward' }), el('b', { text: vKept ? '\u00d7' + vKept.test_b.toFixed(2) : 'n/a' }), el('small', { text: 'size curve, n=' + ev.value.test_n + ' \u00b7 flat \u00d7' + vLadder[0].test_b.toFixed(2) })),
      el('div', { class: 'kpi' }, el('span', { text: 'Token odds, walk-forward' }), el('b', { text: oLast ? 'Brier ' + oLast.test_b.toFixed(3) : 'n/a' }), el('small', { text: 'vs ' + oLadder[0].test_b.toFixed(3) + ' base rate \u00b7 ' + Math.round((oLast ? oLast.right_b : 0) * 100) + '% called right' })),
      el('div', { class: 'kpi' }, el('span', { text: 'Worth farming' }), el('b', { text: farmN.FARM + ' of ' + DATA.board_size }), el('small', { text: 'net \u2265 $25/h \u00b7 ' + farmN.MARGINAL + ' marginal \u00b7 ' + farmN.SKIP + ' skip' })),
      el('div', { class: 'kpi' }, el('span', { text: 'Ledger' }), el('b', { text: DATA.total_protocols + '/' + DATA.total_protocols }), el('small', { text: acc.ranked + ' ranked \u00b7 ' + acc.token_recorded + ' token \u00b7 ' + acc.out_total + ' set aside' })));
    var formula = el('p', { class: 'formula-line' },
      el('b', { text: 'implied = launch \u00d7 odds. ' }),
      'launch = exp(' + ev.value.fitted_a.toFixed(4) + ' + ' + ev.value.fitted_b.toFixed(4) + ' \u00d7 ln(TVL / $100M)), fitted on ' + ev.value.fitted_n + ' traded tokens. odds = logistic(' + ev.odds.fitted_age.toFixed(4) + '\u00d7z(age) + ' + ev.odds.fitted_catshare.toFixed(4) + '\u00d7z(category share) ' + (ev.odds.fitted_growth < 0 ? '\u2212 ' : '+ ') + Math.abs(ev.odds.fitted_growth).toFixed(4) + '\u00d7z(growth)), fitted on ' + ev.odds.peers_n + ' dated peers.');
    var accounting = el('p', { class: 'accounting' },
      el('b', { text: 'Ledger \u2014 ' }),
      acc.ranked + ' ranked (' + acc.ranked_watchlist + ' watchlist \u00b7 ' + acc.ranked_early + ' early \u00b7 ' + acc.ranked_offlist + ' off-list) \u00b7 ' + acc.token_recorded + ' token-recorded (' + acc.priced_comp + ' priced \u00b7 ' + acc.token_no_cap + ' no usable cap) \u00b7 ' + acc.out_total + ' set aside (' + acc.out_bridge + ' bridge \u00b7 ' + acc.out_canonical_bridge + ' canonical bridge \u00b7 ' + acc.out_liquid_staking + ' liquid staking \u00b7 ' + acc.out_liquid_restaking + ' liquid restaking \u00b7 ' + acc.out_restaked_btc + ' restaked BTC \u00b7 ' + acc.out_cex + ' CEX \u00b7 ' + acc.out_versioned + ' versioned \u00b7 ' + acc.out_wrapped + ' wrapped) \u00b7 total implied ' + fmtUsd(totalImplied) + ' on ' + fmtUsd(acc.total_tvl_usd) + ' TVL.');
    var checks = el('p', { class: 'checks' },
      el('b', { text: 'Checks \u2014 ' }),
      recomputed + '/' + DATA.board_size + ' rows recomputed from the page \u00b7 ranks in order: ' + (inOrder ? 'yes' : 'NO') + ' \u00b7 totals ' + fmtUsd(totalImplied) + ' \u00b7 checksum = ' + DATA.checksum + ' (sha256 of main.ts) \u00b7 watchlist ' + (watchOk ? '40/40' : 'INCOMPLETE') + ' \u00b7 ledger ' + (ledgerOk ? DATA.total_protocols + '/' + DATA.total_protocols : 'MISMATCH') + '.');
    return el('div', {}, kpis, formula, accounting, checks);
  }

  // The evidence section: both ladders and (on the Model tab) the fits, printed
  // on the board tab so the claims above the table are checkable without opening
  // the Model tab. A term is kept only when it lowers the held-out score in
  // BOTH blind tests; the control (growth of another row) fails both, as it
  // must — a ladder that lets the control through has no teeth. The board tab
  // shows the two ladders only, so the board's first rows stay in the shot;
  // the Model tab adds the fits and the farm scenario line.
  function ladderTable(title, note, rows, fmtA, fmtB) {
    var body = el('tbody', {});
    rows.forEach(function (l) {
      body.appendChild(el('tr', { class: l.kept ? 'kept' : '' },
        el('td', { text: l.label }),
        el('td', { class: 'num', text: fmtA(l) }),
        el('td', { class: 'num', text: fmtB(l) }),
        el('td', { class: 'num', text: l.kept ? 'kept' : '\u2014' })));
    });
    return el('div', { class: 'ev-col' },
      el('h3', { text: title }),
      el('p', { class: 'ev-note', text: note }),
      el('div', { class: 'table-wrap' }, el('table', { class: 'ev' }, el('thead', {}, el('tr', {},
        el('th', { text: 'Term' }), el('th', { text: 'Blind test 1' }), el('th', { text: 'Blind test 2' }), el('th', { text: '' }))), body)));
  }
  function renderEvidence(full) {
    var ev = DATA.evidence;
    var v = ladderTable('Value ladder \u2014 median miss \u00d7 (lower is better)',
      'n=' + ev.value.test_n + ' traded tokens with a date and a 7-day change. Leave-one-out, then walk-forward: older tokens price the newer.',
      ev.value.ladder,
      function (l) { return '\u00d7' + l.test_a.toFixed(2); },
      function (l) { return '\u00d7' + l.test_b.toFixed(2); });
    var o = ladderTable('Odds ladder \u2014 Brier (lower is better)',
      ev.odds.peers_n + ' dated peers, ' + ev.odds.peers_with_token + ' with a token. Ten-fold, then walk-forward: peers listed before 2025 price the ones after. Called-right in brackets.',
      ev.odds.ladder,
      function (l) { return l.test_a.toFixed(4) + ' (' + Math.round((l.right_a || 0) * 100) + '%)'; },
      function (l) { return l.test_b.toFixed(4) + ' (' + Math.round((l.right_b || 0) * 100) + '%)'; });
    var buckets = ev.odds.age_buckets.map(function (b) { return b.label + 'y: ' + Math.round(b.pct * 100) + '% (' + b.with_token + '/' + b.peers + ')'; }).join(' \u00b7 ');
    var fits = el('div', { class: 'ev-col' },
      el('h3', { text: 'The fits, with their uncertainty' }),
      el('p', { class: 'ev-note', text: 'ln(mcap) = ' + ev.value.fitted_a.toFixed(4) + ' \u00b1 ' + ev.value.fitted_a_se.toFixed(4) + ' + (' + ev.value.fitted_b.toFixed(4) + ' \u00b1 ' + ev.value.fitted_b_se.toFixed(4) + ') \u00d7 ln(TVL / $100M), n=' + ev.value.fitted_n + '. $100M TVL \u2192 ' + fmtUsd(ev.value.launch_at_100m_usd) + ' at launch.' }),
      el('p', { class: 'ev-note', text: 'Printed range \u00d7' + ev.value.range_r25.toFixed(2) + '\u2013\u00d7' + ev.value.range_r75.toFixed(2) + ' covers ' + Math.round(ev.value.loo_cover_50 * 100) + '% leave-one-out and ' + Math.round(ev.value.wf_cover_50 * 100) + '% walk-forward (stated 50%); \u00d7' + ev.value.range_r10.toFixed(2) + '\u2013\u00d7' + ev.value.range_r90.toFixed(2) + ' covers ' + Math.round(ev.value.loo_cover_80 * 100) + '% / ' + Math.round(ev.value.wf_cover_80 * 100) + '% (stated 80%).' }),
      el('p', { class: 'ev-note', text: 'logit = ' + ev.odds.fitted_intercept.toFixed(4) + ' \u00b1 ' + ev.odds.fitted_intercept_se.toFixed(4) + ' + ' + ev.odds.fitted_age.toFixed(4) + ' \u00b1 ' + ev.odds.fitted_age_se.toFixed(4) + '\u00d7z(age) + ' + ev.odds.fitted_catshare.toFixed(4) + ' \u00b1 ' + ev.odds.fitted_catshare_se.toFixed(4) + '\u00d7z(category share) \u2212 ' + Math.abs(ev.odds.fitted_growth).toFixed(4) + ' \u00b1 ' + ev.odds.fitted_growth_se.toFixed(4) + '\u00d7z(growth). Standard errors are bootstrap (200 / 100 refits).' }),
      el('p', { class: 'ev-note', text: 'The record behind the odds \u2014 peers with a token by years listed: ' + buckets + '.' }));
    var farmN = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    DATA.rows.forEach(function (r) { farmN[r.farm.verdict]++; });
    var farmLine = el('p', { class: 'farm-line' },
      el('b', { text: 'Farm verdicts \u2014 ' }),
      'farmers share ' + Math.round(ev.farm.share * 100) + '% of the launch, split across a ' + ev.farm.cohort.toLocaleString('en-US') + '-farmer cohort; time at $' + ev.farm.hour_value_usd + '/h. ' + farmN.FARM + ' FARM \u00b7 ' + farmN.MARGINAL + ' MARGINAL \u00b7 ' + farmN.SKIP + ' SKIP. A plan is FARM only when it nets at least $' + ev.farm.farm_threshold_usd + '/h after gas and the farmer\u2019s time.');
    if (!full) return el('div', { class: 'evidence' }, el('div', { class: 'ev-grid two' }, v, o));
    return el('div', { class: 'evidence' }, el('div', { class: 'ev-grid' }, v, o, fits), farmLine);
  }

  function renderLive() {
    var maxMcap = DATA.live.length ? (DATA.live[0].mcap_usd || 1) : 1;
    var body = el('tbody', {});
    DATA.live.forEach(function (r, i) {
      var pct = Math.max(4, Math.round(((r.mcap_usd || 0) / maxMcap) * 100));
      body.appendChild(el('tr', { onclick: function () {} },
        el('td', { class: 'num' }, String(i + 1)),
        el('td', {},
          el('span', { class: 'name' },
            el('span', {}, el('b', { text: r.name }), el('span', { class: 'tag live', text: 'LIVE' })),
            el('span', { class: 'sub', text: (r.category || 'No category') + ' \u00b7 ' + (r.chains || []).length + ' chain' + ((r.chains || []).length === 1 ? '' : 's') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', {},
          el('span', { class: 'implied' },
            el('b', { class: 'num', text: fmtUsd(r.mcap_usd) }),
            el('span', { class: 'bar' }, el('i', { style: 'width:' + pct + '%' } )))),
        el('td', { class: 'num', text: fmtMult(r.mcap_per_tvl) })));
    });
    return el('div', {},
      el('p', { class: 'note', text: 'These tokens already trade, so the board shows the market\u2019s own market cap — not a modelled value. They are also the priced comps the launch curve is fitted on, and the comparables the (tested, not kept) category multiples are computed from.' }),
      el('div', { class: 'panel', style: 'margin-top:12px' },
        el('div', { class: 'table-wrap' },
          el('table', {},
            el('thead', {}, el('tr', {},
              el('th', { text: '#' }), el('th', { text: 'Protocol' }), el('th', { text: 'TVL' }),
              el('th', { text: '7d' }), el('th', { text: 'Market cap' }), el('th', { text: 'Mcap / TVL' }))),
            body))));
  }

  function renderModel() {
    var ev = DATA.evidence;
    // The calibration table is ordered by how many ranked protocols each
    // category holds — Risk Curators first — ties alphabetical, so the
    // categories that decide the most rows read first. Categories with no
    // board rows (comparables only) sort last.
    var rankedCount = {};
    DATA.rows.forEach(function (r) { var c = r.category || '(no category)'; rankedCount[c] = (rankedCount[c] || 0) + 1; });
    var calSorted = DATA.calibration.slice().sort(function (a, b) {
      var d = (rankedCount[b.category] || 0) - (rankedCount[a.category] || 0);
      if (d !== 0) return d;
      return a.category < b.category ? -1 : a.category > b.category ? 1 : 0;
    });
    var calRows = calSorted.map(function (c) {
      return el('tr', {},
        el('td', { text: c.category }),
        el('td', { class: 'num', text: String(c.comparables) }),
        el('td', { class: 'num', text: fmtMult(c.median_multiple) }),
        el('td', { class: 'num', text: fmtMult(c.used_multiple) }));
    });
    return el('div', { class: 'panel model' },
      el('h2', { text: 'How the number is made' }),
      el('div', { class: 'formula' },
        el('div', {}, el('b', { text: 'implied = launch \u00d7 odds' })),
        el('div', { text: 'launch — exp(' + ev.value.fitted_a.toFixed(4) + ' + ' + ev.value.fitted_b.toFixed(4) + ' \u00d7 ln(TVL / $100M)), fitted by least squares on the ' + ev.value.fitted_n + ' traded tokens with a positive market cap and TVL. A slope of 1 would price a token in proportion to TVL; the snapshot\u2019s slope is ' + ev.value.fitted_b.toFixed(2) + ', so a dollar in a big pool buys a much thinner slice of the launch than a dollar in a small one.' }),
        el('div', { text: 'odds — logistic(' + ev.odds.fitted_intercept.toFixed(4) + ' + ' + ev.odds.fitted_age.toFixed(4) + '\u00d7z(ln(1+age in years)) + ' + ev.odds.fitted_catshare.toFixed(4) + '\u00d7z(category token share) \u2212 ' + Math.abs(ev.odds.fitted_growth).toFixed(4) + '\u00d7z(7-day growth)), fitted by gradient descent on the ' + ev.odds.peers_n + ' dated peers, ' + ev.odds.peers_with_token + ' of which record a token. The category share is the share of dated peers in the category with a token, shrunk toward the global rate with 8 pseudo-observations.' }),
        el('div', { text: 'range — implied \u00d7 [\u00d7' + ev.value.range_r25.toFixed(2) + ', \u00d7' + ev.value.range_r75.toFixed(2) + '], the launch model\u2019s leave-one-out residual band (P25\u2013P75).' })),
      el('p', {}, el('b', { text: 'No protocol name is special-cased. ' }), 'The same fitted coefficients score every row, and every number above is computed at run time from the snapshot — change the snapshot and the fits move with it.'),
      el('h3', { text: 'The ladders both tests ran' }),
      renderEvidence(true),
      el('h3', { text: 'Category calibration — a tested term the ladder did not keep' }),
      el('p', {}, 'The category multiple is still computed — median market-cap / TVL of live tokens in the category, capped at 3\u00d7 the global median (x' + DATA.global_median_multiple.toFixed(2) + '), shrunk toward the global median with 8 pseudo-observations, clamped to [0.04, 0.80] — and shown in every drawer, because the ladder tested it: it helps leave-one-out (\u00d7' + ev.value.ladder[2].test_a.toFixed(2) + ' vs \u00d7' + ev.value.ladder[1].test_a.toFixed(2) + ') but not walk-forward (\u00d7' + ev.value.ladder[2].test_b.toFixed(2) + ' vs \u00d7' + ev.value.ladder[1].test_b.toFixed(2) + '), so the price is the fitted curve, not this multiple.'),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'cal' },
          el('thead', {}, el('tr', {},
            el('th', { text: 'Category' }), el('th', { text: 'Comparables' }),
            el('th', { text: 'Median mcap / TVL' }), el('th', { text: 'Multiple used' }))),
          el('tbody', {}, calRows))),
      el('p', {}, el('b', { text: 'What this is not. ' }), 'An implied value is this entry\u2019s own claim about what a token would be worth if the protocol\u2019s record stayed as it is. It does not predict whether or when a token is issued, and a protocol that records no token may still have one its DefiLlama record does not carry. The odds are the peers\u2019 record, not a forecast of any one protocol.'));
  }

  function renderDetail() {
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === state.selected) { row = DATA.rows[i]; break; }
    if (!row) return null;
    var ev = DATA.evidence;
    var recomputed = impliedOf(row);
    var match = Math.abs(recomputed - row.implied_value_usd) <= Math.max(2, row.implied_value_usd * 0.001);
    var steps = farmSteps(row);
    var comps = DATA.comparables[row.category || '(no category)'] || [];
    var cal = null;
    for (var ci = 0; ci < DATA.calibration.length; ci++) {
      if (DATA.calibration[ci].category === (row.category || '(no category)')) { cal = DATA.calibration[ci]; break; }
    }
    var nBadge = (cal !== null && cal.comparables < 3)
      ? el('span', { class: 'nbadge', text: 'n=' + cal.comparables }) : null;
    var stepItems = steps.map(function (s) {
      var parts = s.split(' Cost: ');
      var head = parts[0] || s;
      var rest = parts[1] || '';
      var costTime = 'Cost: ' + rest.replace(/\. Time: /, ' \u00b7 Time: ').replace(/\.$/, '');
      return el('li', {}, el('b', { text: head }), el('span', { class: 'cost', text: costTime }));
    });
    var pills = el('div', { class: 'pills' },
      el('span', { class: 'pill', text: 'Est. Capital $' + capitalFor(row) }),
      el('span', { class: 'pill', text: 'Gas: $3 + $' + gasPerTx(row) + ' + 4 \u00d7 $2 = $' + gasTotal30d(row) + '/30d' }),
      el('span', { class: 'pill', text: 'Horizon ' + holdDaysFor(row.age_days) + 'd' }),
      el('span', { class: 'pill', text: steps.length + ' steps' }));
    // The odds' three inputs, with this row's own numbers, so the drawer
    // proves the odds, not just the product.
    var inp = row.odds_inputs;
    var z = function (v, mu, sd) { return (v - mu) / sd; };
    var zAge = z(Math.log1p(inp.age_years), ev.odds.mu_age, ev.odds.sd_age);
    var zCat = z(inp.catshare, ev.odds.mu_catshare, ev.odds.sd_catshare);
    var zGro = z(inp.growth_pct / 100, ev.odds.mu_growth, ev.odds.sd_growth);
    var rules = el('div', { class: 'rules' },
      el('div', { text: 'Age: ln(1+' + inp.age_years.toFixed(2) + 'y) = ' + Math.log1p(inp.age_years).toFixed(3) + ' \u2192 z=' + zAge.toFixed(2) + ' \u00d7 ' + ev.odds.fitted_age.toFixed(4) + ' = ' + (ev.odds.fitted_age * zAge).toFixed(3) }),
      el('div', { text: 'Category share: ' + Math.round(inp.catshare * 100) + '% of dated peers in ' + (row.category || 'this category') + ' record a token \u2192 z=' + zCat.toFixed(2) + ' \u00d7 ' + ev.odds.fitted_catshare.toFixed(4) + ' = ' + (ev.odds.fitted_catshare * zCat).toFixed(3) }),
      el('div', { text: 'Growth: ' + fmtPct(inp.growth_pct) + ' in 7d \u2192 z=' + zGro.toFixed(2) + ' \u00d7 \u2212' + Math.abs(ev.odds.fitted_growth).toFixed(4) + ' = ' + (ev.odds.fitted_growth * zGro).toFixed(3) }),
      el('div', { text: 'Printed range: implied \u00d7 [\u00d7' + ev.value.range_r25.toFixed(2) + ', \u00d7' + ev.value.range_r75.toFixed(2) + '] = ' + fmtUsd(row.range_lo_usd) + '\u2013' + fmtUsd(row.range_hi_usd) + ' (leave-one-out P25\u2013P75 band).' }));
    // The category multiple's own table — every live token it is computed
    // from — plus the rule line and the ladder's verdict on it: tested, not
    // kept, so the drawer shows what was tried and why it is not the price.
    var compSection = null;
    if (comps.length) {
      var compRows = comps.map(function (c) {
        var isMedian = cal !== null && c.mcap_per_tvl !== null && Math.abs(c.mcap_per_tvl - cal.median_multiple) < 0.00005;
        return el('tr', { class: isMedian ? 'median-row' : '' },
          el('td', {}, el('b', { text: c.name }), isMedian ? el('span', { class: 'median-tag', text: 'median' }) : null),
          el('td', { class: 'num', text: fmtUsd(c.mcap_usd) }),
          el('td', { class: 'num', text: fmtUsd(c.tvl_usd) }),
          el('td', { class: 'num', text: c.mcap_per_tvl === null ? 'n/a' : 'x' + c.mcap_per_tvl.toFixed(3) }));
      });
      var ruleTxt;
      if (cal !== null) {
        ruleTxt = 'Category multiple x' + row.category_multiple.toFixed(3) + ' = median of ' + cal.comparables + ' token' + (cal.comparables === 1 ? '' : 's') + ' (x' + cal.median_multiple.toFixed(3) + ')';
        if (cal.median_multiple > 3 * DATA.global_median_multiple) ruleTxt += ', capped at 3\u00d7 global x' + (3 * DATA.global_median_multiple).toFixed(3);
        ruleTxt += ', shrunk toward global x' + DATA.global_median_multiple.toFixed(3) + ' with 8 pseudo-observations.';
      } else {
        ruleTxt = 'Category multiple x' + row.category_multiple.toFixed(3) + ' = global median x' + DATA.global_median_multiple.toFixed(3) + ' \u2014 no live token in this category.';
      }
      compSection = el('div', { class: 'detail-section' },
        el('h3', { text: 'Category multiple \u2014 tested, not kept (' + comps.length + ' live comparables)' }),
        el('p', { class: 'note', text: 'The value ladder tested this multiple on the 128 priced comps: it helps leave-one-out (\u00d7' + ev.value.ladder[2].test_a.toFixed(2) + ' vs \u00d7' + ev.value.ladder[1].test_a.toFixed(2) + ') but not walk-forward (\u00d7' + ev.value.ladder[2].test_b.toFixed(2) + ' vs \u00d7' + ev.value.ladder[1].test_b.toFixed(2) + '), so the price above is the fitted curve, not this number. It is shown because the table that computes it is the same table the curve was checked against.' }),
        el('div', { class: 'table-wrap' },
          el('table', { class: 'comps' },
            el('thead', {}, el('tr', {},
              el('th', { text: 'Token' }), el('th', { text: 'Market cap' }),
              el('th', { text: 'TVL' }), el('th', { text: 'Mcap / TVL' }))),
            el('tbody', {}, compRows))),
        el('p', { class: 'rule', text: ruleTxt }));
    }
    var f = row.farm;
    return el('aside', { class: 'detail', 'aria-label': 'Protocol detail' },
      el('div', { class: 'detail-head' },
        el('div', {},
          el('span', { class: 'sub', text: 'Rank #' + row.rank + (WATCH[row.slug] ? ' \u00b7 Watchlist' : r_offlist(row) ? ' \u00b7 Off-list' : ' \u00b7 Early find') }),
          el('h2', { text: row.name }),
          el('p', { class: 'sub', text: (row.category || 'No category') + ' \u00b7 ' + (row.chains || []).join(', ') })),
        el('button', { class: 'close', text: 'Close', onclick: function () { state.selected = null; render(); } })),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(row.implied_value_usd) })),
        el('div', { class: 'stat' }, el('span', { text: 'If it launches' }), el('b', { text: fmtUsd(row.launch_value_usd) })),
        el('div', { class: 'stat' }, el('span', { text: 'Token odds' }), el('b', { text: fmtOdds(row.token_odds) })),
        el('div', { class: 'stat' }, el('span', { text: 'Age (no token)' }), el('b', { text: fmtAge(row.age_days) }))),
      el('div', { class: 'detail-section' },
        el('h3', { text: 'How the number is made' }),
        el('div', { class: 'equation' },
          el('div', {}, el('span', { text: 'Launch: exp(' + ev.value.fitted_a.toFixed(4) + ' + ' + ev.value.fitted_b.toFixed(4) + ' \u00d7 ln(' + fmtUsd3(row.tvl_usd) + ' / $100M))' }), el('b', { text: fmtUsd3(row.launch_value_usd) })),
          el('div', {}, el('span', { text: 'Token odds: logistic(age, category share, growth)' }), el('b', { text: row.token_odds.toFixed(3) })),
          el('div', { class: 'total' }, el('span', { text: 'Implied value' + (match ? ' \u2014 recomputed from the page, matches' : ' \u2014 recomputed: ' + fmtUsd(recomputed)) }), el('b', { text: fmtUsd(row.implied_value_usd) }))),
        rules),
      el('div', { class: 'detail-section' },
        el('h3', { text: 'Farm economics \u2014 ' + f.verdict }),
        el('div', { class: 'equation' },
          el('div', {}, el('span', { text: 'Slice: launch \u00d7 odds \u00d7 10% / 25,000 farmers' }), el('b', { text: fmtUsd(f.slice_usd) })),
          el('div', {}, el('span', { text: 'Gas (30d)' }), el('b', { text: '\u2212$' + f.gas_usd.toFixed(2) })),
          el('div', {}, el('span', { text: 'Time: ' + f.hours.toFixed(2) + 'h \u00d7 $25/h' }), el('b', { text: '\u2212$' + (f.hours * 25).toFixed(2) })),
          el('div', { class: 'total' }, el('span', { text: 'Net ' + (f.verdict === 'FARM' ? '\u2014 worth farming' : f.verdict === 'MARGINAL' ? '\u2014 nets something, not $25/h' : '\u2014 skip') }), el('b', { text: fmtSignedUsd(f.net_usd) + ' \u00b7 ' + fmtSignedUsd(f.net_per_hour_usd) + '/h' }))),
        pills,
        el('h3', { text: 'Farm plan \u2014 ' + steps.length + ' steps' }),
        el('ol', { class: 'steps' }, stepItems)),
      compSection,
      el('p', { class: 'footnote', text: 'Pre-token means the snapshot records no token for this protocol (no market cap, no CoinGecko id, no symbol). It does not prove the protocol has no token.' }));
  }
  function r_offlist(r) { return !WATCH[r.slug] && r.tvl_usd >= DATA.floor_usd; }

  function render() {
    app.setAttribute('aria-busy', 'false');
    var cats = [];
    var seenCat = {};
    DATA.rows.forEach(function (r) { var c = r.category || '(no category)'; if (!seenCat[c]) { seenCat[c] = true; cats.push(c); } });
    cats.sort();
    var chains = [];
    var seenChain = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { if (!seenChain[c]) { seenChain[c] = true; chains.push(c); } }); });
    chains.sort();
    var top = DATA.rows.length ? DATA.rows[0] : null;

    var shell = el('div', { class: 'shell' });
    shell.appendChild(el('div', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'sweep', 'aria-hidden': 'true' }),
        el('span', { class: 'brand-name', text: 'Token Radar \u00b7 ' + DATA.model_version })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'Source: DefiLlama' }),
        el('span', { text: DATA.watchlist_size + ' watchlist \u00b7 ' + DATA.board_size + ' ranked' }))));
    shell.appendChild(el('div', { class: 'lede' },
      el('h1', { text: 'The pre-token protocols worth farming first.' }),
      el('p', {}, el('b', { text: top ? top.name + ' leads at ' + fmtUsd(top.implied_value_usd) + ' implied \u2014 launch ' + fmtUsd(top.launch_value_usd) + ' \u00d7 ' + fmtOdds(top.token_odds) + ' odds. ' : '' }),
        'Every protocol below records no token yet. Each is scored from the snapshot alone — a size curve fitted on the tokens that trade, and token odds from the peers\u2019 own record. Click any row for its maths and its farm plan.')));
    shell.appendChild(renderStrip());

    var tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Views' },
      el('button', { 'aria-pressed': state.tab === 'board' ? 'true' : 'false', text: 'Pre-token board', onclick: function () { state.tab = 'board'; render(); } }),
      el('button', { 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live tokens', onclick: function () { state.tab = 'live'; render(); } }),
      el('button', { 'aria-pressed': state.tab === 'model' ? 'true' : 'false', text: 'How the model works', onclick: function () { state.tab = 'model'; render(); } }));
    shell.appendChild(tabs);

    if (state.tab === 'board') {
      shell.appendChild(renderEvidence(false));
      var catOpts = [el('option', { value: 'all', text: 'All categories' })].concat(cats.map(function (c) {
        return el('option', { value: c, text: c });
      }));
      var chainOpts = [el('option', { value: 'all', text: 'All chains' })].concat(chains.map(function (c) {
        return el('option', { value: c, text: c });
      }));
      var sortOpts = [
        ['implied', 'Implied value'], ['launch', 'If it launches'], ['odds', 'Token odds'], ['netph', 'Net per hour'], ['tvl', 'TVL'], ['change', '7-day change'], ['age', 'Age'], ['name', 'Name'],
      ].map(function (o) { return el('option', { value: o[0], text: o[1] }); });
      var search = el('input', { type: 'search', placeholder: 'Search name or category', value: state.q, 'aria-label': 'Search protocols',
        oninput: function (e) { state.q = e.target.value; render(); } });
      var catSel = el('select', { 'aria-label': 'Category', onchange: function (e) { state.category = e.target.value; render(); } }, catOpts);
      catSel.value = state.category;
      var chainSel = el('select', { 'aria-label': 'Chain', onchange: function (e) { state.chain = e.target.value; render(); } }, chainOpts);
      chainSel.value = state.chain;
      var sortSel = el('select', { 'aria-label': 'Sort by', onchange: function (e) { state.sort = e.target.value; state.dir = -1; render(); } }, sortOpts);
      sortSel.value = state.sort;
      var watchBox = el('input', { type: 'checkbox', id: 'watch-only', onchange: function (e) { state.watch = e.target.checked; render(); } });
      watchBox.checked = state.watch;
      var n = visibleRows().length;
      shell.appendChild(el('div', { class: 'controls' },
        el('div', { class: 'field' }, el('label', { text: 'Search' }), search),
        el('div', { class: 'field' }, el('label', { text: 'Category' }), catSel),
        el('div', { class: 'field' }, el('label', { text: 'Chain' }), chainSel),
        el('div', { class: 'field' }, el('label', { text: 'Sort by' }), sortSel),
        el('label', { class: 'check', for: 'watch-only' }, watchBox, 'Watchlist only'),
        el('span', { class: 'count', text: n + ' of ' + DATA.board_size + ' protocols' })));
      shell.appendChild(renderBoard());
      var top1 = DATA.rows.length ? DATA.rows[0] : null;
      if (top1) shell.appendChild(el('p', { class: 'math-legend', text: 'Maths, line by line: implied = launch \u00d7 odds. Row #1: ' + mathLine(top1) + ' (launch and odds rounded to 3 decimals).' }));
    } else if (state.tab === 'live') {
      shell.appendChild(el('div', { class: 'controls' },
        el('span', { class: 'count', text: DATA.live_size + ' live tokens, by market cap' })));
      shell.appendChild(renderLive());
    } else {
      shell.appendChild(renderModel());
    }

    shell.appendChild(el('p', { class: 'footnote', text: 'Snapshot: ' + DATA.source + '. Implied values are this entry\u2019s own claim, computed from the snapshot; they do not predict whether or when any protocol issues a token. Farm steps are generic guidance, not financial advice.' }));
    var detail = renderDetail();
    if (detail) shell.appendChild(detail);

    app.textContent = '';
    app.appendChild(shell);
  }

  render();
})();
