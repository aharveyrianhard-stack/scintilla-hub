// H-FRONT (P3, 25 Sep) — the Hub's company front: a company opens on CHART (the Station chart pane, timeframe row local
// to the Hub), EXPAND gives it the full width, REVENUE sits on the board, FUNDAMENTALS embeds the Station's shell under
// one line of the Hub's own numbers, and the three lists (LIKED / FAVORITES / RADAR). Offline: functions are sliced
// out of the page by name and run with stubs; nothing leaves the process.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync(process.env.SC_PAGE || new URL("../index.html", import.meta.url), "utf8");
function fn(name) {
  const start = page.search(new RegExp("^(async )?function " + name + "\\b", "m"));
  assert.ok(start >= 0, name + " present");
  const end = page.indexOf("\n}\n", start);
  return page.slice(start, end + 3);
}
const line = (re) => { const m = page.match(re); assert.ok(m, String(re)); return m[0] + "\n"; };
const clickCase = (name) => { const m = page.match(new RegExp('    case "' + name + '": \\{[\\s\\S]*?\\n      break;\\n    \\}\\n')); assert.ok(m, name); return m[0]; };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (v) => { if (v == null) return null; const n = typeof v === "number" ? v : parseFloat(v); return Number.isFinite(n) ? n : null; };
const LISTS_SRC = page.slice(page.indexOf("const LIST_COHS = "), page.indexOf("/* apply one intent"));
const FRONT_CONSTS = line(/^const CO_LANDING_TAB = [^\n]*/m) + line(/^const STATION_CHART_URL = [^\n]*/m) + line(/^const STATION_FUND_URL = [^\n]*/m) +
  line(/^const CO_RANGES = [^\n]*/m) + line(/^const CO_RANGE_KEY = [^\n]*/m) + line(/^const CO_CHART_RSI = [^\n]*/m) + line(/^const CO_FRAME_TABS = [^\n]*/m) +
  /* SWITCH-ON — the clouds switch (hub.chart.clouds) feeds coChartSrc; with no lsGet in scope it reads as "on" */
  line(/^const CO_CLOUDS_KEY = [^\n]*/m) + fn("coCloudsOn").replace("lsGet(", '(typeof lsGet === "function" ? lsGet : () => null)(');
const CO_TABS = JSON.parse(page.match(/^const CO_TABS = (\[[^\]]*\]);/m)[1]);
const fmtCap = new Function("num", fn("fmtCap") + "\nreturn fmtCap;")(num);

/* ── HF-1 · CHART first ─────────────────────────────────────────────────────────────────────── */
/* D2 (27 Sep) replaced the landing rule: the chart is no longer a tab — it is always on top — so a company opens on the
   tab this browser last used, GEIGER the first time. */
test("a company opens on the tab this browser last used (GEIGER the first time); CHART is not a tab any more", () => {
  assert.deepEqual(CO_TABS, ["GEIGER", "FUNDAMENTALS", "ESTIMATES", "COMPS", "FINANCIALS", "STATS", "NEWS", "SOCIAL", "EVENTS", "READ"], "R3 — every tab in one row; C2 (30 Sep) — COMPS beside ESTIMATES");
  const kit = (stored) => { const S = { coTab: "FINANCIALS", readTab: "BUSINESS" }; let seen = null;
    const pinLeft = new Function("S", "clearRotate", "favList", "loadLeft", "LEFT_STATE", "ROT_INDEX", "lsGet", "CO_TABS",
      FRONT_CONSTS + line(/^const CO_TAB_KEY = [^\n]*/m) + line(/^function coTabOk[^\n]*/m) + line(/^function coSavedTab[^\n]*/m) + fn("pinLeft") + "\nreturn pinLeft;")(
      S, () => {}, () => ["MU"], () => { seen = S.coTab; }, "AUTO", 0, (k) => (k === "hub.company.tab" ? stored : null), CO_TABS);
    pinLeft("NVDA"); return { seen, S }; };
  assert.equal(kit(null).seen, "GEIGER", "first time: GEIGER");
  assert.equal(kit("EVENTS").seen, "EVENTS", "then the remembered tab");
  assert.equal(kit("STATS").seen, "STATS", "STATS is remembered (R3: in the row, no MORE)");
  assert.equal(kit("CHART").seen, "GEIGER", "a stored CHART (retired) falls back to GEIGER");
  assert.equal(kit("SOCIAL").seen, "SOCIAL", "R3 — SOCIAL is back (keyword mentions) and remembered");
  assert.equal(kit(null).S.readTab, "VERDICT");
  /* every entry that opens a company goes through pinLeft: the board row, search, a ticker link */
  assert.match(fn("openCo"), /if \(wasDash\) pinLeft\(t\);/);
  assert.match(page, /LEFT_HEAT = false; openCo\(a\.dataset\.t\); break;/, "a board row opens through openCo");
});

function chartKit(stored) {
  const store = { "hub.chart.range": stored };
  /* H2 — the tab also asks (once) whether the Station knows ?bare=hub and schedules its "last bar" stamp: stubbed here */
  return new Function("esc", "lsGet", "coPaneModeProbe", "coChartStamp", "CO_HUB_PANE", "setTimeout", "const scChartFirstHold = () => {};   /* H2 — the sparkline pacer's hold: stubbed */\n" + line(/^function scSrcName[^\n]*/m) + FRONT_CONSTS + fn("coRange") + fn("coChartSrc") + fn("coChartTabHTML") +
    "\nreturn { coRange, coChartSrc, coChartTabHTML };")(esc, (k) => (k in store ? store[k] : null), () => {}, () => {}, false, () => {});
}
test("the CHART tab is the Station chart pane, with five timeframes (H3, 1 Oct) and the remembered range", () => {
  const k = chartKit("4h");
  const html = k.coChartTabHTML("MU");
  assert.deepEqual([...html.matchAll(/data-r="([^"]+)"/g)].map((m) => m[1]), ["1h", "4h", "1D", "3D", "1W"]);
  assert.match(html, /class="sc-cofr__tf on" aria-pressed="true" data-act="corange" data-r="4h"/, "the remembered range is lit");
  /* H2 — pane mode for the Hub (?bare=hub) and the RSI fan by its own width rule (rsi=auto) */
  /* R3 — the Lab's six-line RSI fan (rsi=1), whatever the timeframe (D2 had sent one line: rsi=<range>) */
  assert.match(html, /<iframe class="sc-cofr__frame" id="coChartFrame"[^>]*src="https:\/\/station\.scintillahub\.ai\/chart\/\?bare=hub&amp;t=MU&amp;range=4h&amp;clouds=1&amp;rsi=1&amp;bubble=1d%3A60"/);
  assert.match(html, /class="sc-cofr is-legacy"/, "until the Station answers that it knows ?bare=hub, its own toolbar is tucked under the Hub's row");
  assert.match(html, /id="coChartAsOf">last bar …<\/span> · FMP/, "the bar source and its age are on the screen");
  assert.doesNotMatch(html, /tradingview/i, "never a TradingView embed");
  assert.equal(chartKit(null).coRange(null), "1D", "default 1D");
  assert.equal(chartKit("garbage").coRange("2m"), "1D", "a range outside the row falls back to 1D");
  assert.equal(chartKit(null).coRange("15m"), "1D", "H3 — 15m left the row: a browser that remembered it opens on 1D");
  assert.doesNotMatch(k.coChartSrc("MU", "1D", false), /rsi/, "the RSI fan can still be switched off");
  assert.match(k.coChartSrc("mu", "1W", true), /\?bare=hub&t=MU&range=1W&clouds=1&rsi=1&bubble=1d%3A20$/);
  assert.match(page, /^const CO_CHART_RSI = true;/m, "R3 — the six-line fan");
  assert.doesNotMatch(page, /chart\/\?bare=1/, "never bare=1: that is the deck's mode and blanks the price badge in the Hub");
});

test("clicking a timeframe writes ONLY the iframe's src and the browser's memory", () => {
  const frame = { src: "https://station.scintillahub.ai/chart/?t=MU&range=1D&clouds=1" };
  const btns = ["1h", "4h", "1D", "3D", "1W"].map((r) => ({ dataset: { r }, on: r === "1D", attrs: {},
    classList: { toggle(c, v) { this.o.on = v; } }, setAttribute(k, v) { this.attrs[k] = v; } }));
  btns.forEach((b) => { b.classList.o = b; });
  const saved = {};
  const run = new Function("a", "e", "el", "lsSet", "document", "LEFT_T", "esc", "coChartStamp",
    "const scChartFirstHold = () => {};   /* H2 — the sparkline pacer's hold: stubbed */\n" + line(/^function scSrcName[^\n]*/m) + FRONT_CONSTS + fn("coRange") + fn("coChartSrc") + "\nswitch (\"corange\") {\n" + clickCase("corange") + "}");
  const e = { stopped: false, preventDefault() {}, stopPropagation() { this.stopped = true; } };
  run({ dataset: { r: "3D" } }, e, (id) => (id === "coChartFrame" ? frame : null), (k, v) => { saved[k] = v; },
    { querySelectorAll: () => btns }, "MU", esc, () => {});
  assert.equal(frame.src, "https://station.scintillahub.ai/chart/?bare=hub&t=MU&range=3D&clouds=1&rsi=1&bubble=4h%3A12");
  assert.deepEqual(saved, { "hub.chart.range": "3D" });
  assert.deepEqual(btns.filter((b) => b.on).map((b) => b.dataset.r), ["3D"]);
  assert.ok(e.stopped, "a timeframe click never reaches the board row underneath");
});

test("the embedded tabs are not reloaded when the company payload lands, and never blanked to 'loading'", () => {
  const ll = fn("loadLeft");
  assert.match(ll, /\} else if \(S\.coTab !== "GEIGER" && !CO_FRAME_TABS\.has\(S\.coTab\)\) \{/);
  assert.match(ll, /if \(S\.coTab !== "GEIGER" && !CO_FRAME_TABS\.has\(S\.coTab\)\) renderLeftPanel\(\);/);
  assert.match(clickCase("cotab"), /S\.coTab !== "GEIGER" && !CO_FRAME_TABS\.has\(S\.coTab\) && !heavyReady/);
});

test("EXPAND hides the board and gives the company the full width; COLLAPSE restores it; a choice per visit, never remembered (H7, 2 Oct)", () => {
  const head = page.slice(0, page.indexOf("</head>"));
  assert.match(head, /body\.co-exp #boardPanel\{display:none !important\}/);
  assert.match(head, /body\.co-exp \.sc-body2\{grid-template-columns:minmax\(0,1fr\) !important\}/);
  const cls = new Set(), saved = {}, btn = { outerHTML: "" };
  const env = { LEFT_STATE: "PINNED", LEFT_T: "MU", LEFT_HEAT: false };
  const kit = new Function("S", "document", "lsGet", "lsSet", "el", "env",
    line(/^const CO_RANGE_KEY = [^\n]*/m) + "let CO_EXPANDED = false;\nconst cvRailRepaint = () => {};\nconst cvRailFreeze = () => {};\n" +   /* D2 — the expanded view's name rail is filled when it shows; R4 review fix — opening EXPAND takes a fresh list order */
    "Object.defineProperty(globalThis, '__hf', { value: 1, configurable: true });\n" +
    fn("coExpandOn") + fn("coExpandBtnHTML") +
    fn("coExpandApply").replace("LEFT_STATE, LEFT_T, LEFT_HEAT", "env.LEFT_STATE, env.LEFT_T, env.LEFT_HEAT") +
    "\nreturn { click(e) { const a = null; switch (\"coexpand\") {\n" + clickCase("coexpand") + "} }, apply: coExpandApply, get on() { return CO_EXPANDED; } };")(
    { sec: "COMPANY" }, { body: { classList: { toggle(c, v) { if (v) cls.add(c); else cls.delete(c); } } } },
    () => null, (k, v) => { saved[k] = v; }, (id) => (id === "coExpBtn" ? btn : null), env);
  const e = { preventDefault() {}, stopPropagation() {} };
  kit.click(e);
  assert.ok(cls.has("co-exp"), "expanded: the board hides");
  assert.deepEqual(saved, {}, "H7 — nothing is written to the browser: EXPAND is pressed per visit (Alan, 2 Oct: a ticker click must open the right-side view, never the expanded state)");
  assert.match(btn.outerHTML, />COLLAPSE</);
  kit.click(e);
  assert.ok(!cls.has("co-exp"), "collapsed: the board is back");
  assert.deepEqual(saved, {});
  assert.match(btn.outerHTML, />EXPAND</);
  /* the choice only applies while a company is pinned: never an empty pane over a hidden board */
  kit.click(e); env.LEFT_STATE = "AUTO"; kit.apply();
  assert.ok(!cls.has("co-exp"), "no company pinned → the board is never hidden");
  env.LEFT_STATE = "PINNED"; kit.apply();
  assert.ok(cls.has("co-exp"), "pin again → it comes back expanded");
  assert.match(page, /^let CO_EXPANDED = false;/m, "H7 — never read from the browser at load: every page load, and every fresh open (openCo), starts collapsed");
  assert.doesNotMatch(page, /lsGet\(CO_EXP_KEY\)/);
  assert.match(fn("renderLeftPanel"), /coExpandApply\(\);/, "every left-panel paint re-applies it");
  assert.match(fn("cvLineHTML"), /coExpandBtnHTML\(\)/, "the control sits at the end of the company line (D2)");
});

/* ── HF-2 · REVENUE ─────────────────────────────────────────────────────────────────────────── */
const revKit = new Function("num", "esc", "fmtCap", fn("fmtRevCell") + fn("fmtRevLocal") + fn("revTitle") + fn("revCellHTML") +
  "\nreturn { fmtRevCell, fmtRevLocal, revTitle, revCellHTML };")(num, esc, fmtCap);
test("REVENUE is a board column beside MKT CAP, read from fundamentals.revenue_ttm in the board's own read", () => {
  const cols = page.match(/const BOARD_COLS = \[(.*?)\];/s)[1];
  assert.match(cols, /\["Mkt Cap","mc"\], \["Revenue","rev"\]/);
  assert.match(page, /pg\("fundamentals\?select=ticker,eps_ttm,revenue_ttm,updated_ts"\)/, "the read the board already made, two columns wider");
  assert.match(page, /REVTTM\[r\.ticker\] = \{ v: \(rv != null && rv > 0 && !ccy\) \? rv : null/, "a stored 0, or a non-USD figure, is never a dollar value");
  assert.match(page, /const ccy = estNonUsd\(r\.ticker\) \? estCcy\(r\.ticker\) : null;/, "the currency rule F P/E already follows");
  assert.match(fn("boardRowsHTML"), /mcapCellHTML\(d\.t, d\.mc, d\.mcAsOf\) \+\n\s+revCellHTML\(d\.t, d\.rev, d\.revAsOf, d\.revCcy, d\.revLocal, d\.revZero\)/);
});
test("REVENUE formats as $12.3B / $845M and absent is a blank cell, never 0", () => {
  assert.equal(revKit.fmtRevCell(12.3e9), "$12.3B");
  assert.equal(revKit.fmtRevCell(845e6), "$845M");
  assert.equal(revKit.fmtRevCell(90274000000), "$90.3B");
  for (const absent of [null, undefined, 0, -5]) assert.equal(revKit.fmtRevCell(absent), "", String(absent));
  const blank = revKit.revCellHTML("BTCUSD", null, null);
  assert.match(blank, /<span class="sc-rev" id="lrv_BTCUSD" title="revenue not on file \(fundamentals\.revenue_ttm\)"><\/span>/);
  assert.match(revKit.revCellHTML("MU", 90274000000, 1789884421), /title="trailing-twelve-month revenue · fundamentals\.revenue_ttm · stored 2026-09-20">\$90\.3B</);
});
test("a non-USD revenue is never printed as dollars and never converted: withheld from the column, currency named", () => {
  /* live 2026-09-25: TSM's stored revenue_ttm is 4,450,400,000,000 — TWD. As dollars it would top the board at "$4.5T". */
  const cell = revKit.revCellHTML("TSM", null, 1789884421, "TWD", 4450400000000, false);
  assert.match(cell, /class="sc-rev is-ccy"[^>]*>in TWD<\/span>/);
  assert.doesNotMatch(cell, />\$/, "no dollar figure in the cell");
  assert.match(cell, /revenue reported in TWD \(TWD 4\.5T\) · not converted: no dated FX rate is stored/);
  assert.equal(revKit.fmtRevLocal(1044.2e9, "CNY"), "CNY 1.0T");
  const zero = revKit.revCellHTML("QS", null, 1789884421, null, null, true);
  assert.match(zero, /title="stored as 0 \(no revenue reported: pre-revenue, or a fund\) · shown blank, not as a number[^"]*"><\/span>/);
});
test("every function and store this change adds is declared exactly once in the page (a twin silently replaces the first)", () => {
  /* the first draft of this change declared fmtRev, which the EVENTS room already declares: the later one won, so the
     board ran the EVENTS formatter while these tests passed against the unused copy. Never again, for any new name. */
  const names = ["coRange", "coChartSrc", "coFundSrc", "coChartTabHTML", "coBoardRow", "coFundLineHTML", "coFundTabHTML", "coExpandOn",
    "coExpandBtnHTML", "coExpandApply", "isListCoh", "listMembers", "listApply", "listRowsFor", "listsFromRows", "listCtlHTML",
    "coIdentLists", "coListsRepaint", "listsRepaint", "listsLoad", "listStore", "listIntent", "toggleList", "fmtRevCell", "fmtRevLocal", "revTitle", "revCellHTML"];
  for (const n of names) assert.equal((page.match(new RegExp("(^|[^.\\w])(async )?function " + n + "\\(", "gm")) || []).length, 1, n);
  for (const n of ["CO_LANDING_TAB", "STATION_CHART_URL", "STATION_FUND_URL", "CO_RANGES", "CO_CHART_RSI", "CO_FRAME_TABS", "CO_EXPANDED",
    "LIST_COHS", "SUB_LISTS", "LISTS", "LISTS_READ", "LISTS_SEL", "LIST_WRITES", "REVTTM"])
    assert.equal((page.match(new RegExp("(const|let|var) " + n + " ?=", "g")) || []).length, 1, n);
});
test("sorting by REVENUE orders numerically; a name with no revenue sorts last both ways, exactly like every other column (S7)", () => {
  const rows = [{ t: "A", rev: 2e9 }, { t: "B", rev: null }, { t: "C", rev: 90e9 }, { t: "D", rev: 845e6 }, { t: "E", rev: 12.3e9 }];
  const order = (dir) => new Function("S", "window", "num", fn("boardSortValue") + fn("boardSortNumber") + fn("computeBoardOrder") + "\nreturn computeBoardOrder();")(
    { sort: { key: "rev", dir }, rows }, { SC_RANK_READY: true }, (x) => (x == null ? null : Number(x)));
  assert.deepEqual(order(-1), ["C", "E", "A", "D", "B"], "largest first, numerically (not $845M above $2.0B as text would)");
  /* S7 (2 Oct): the shared rule is now empty last in both directions (was: absent = lowest, so first when ascending) */
  assert.deepEqual(order(1), ["D", "A", "E", "C", "B"], "ascending: smallest to largest, the blank still last");
});

/* ── HF-3 · FUNDAMENTALS ────────────────────────────────────────────────────────────────────── */
const fundKit = (rows) => new Function("S", "ALLROWS", "PRICES", "esc", "num", "fmtCap", "fmtC", "fmtPxIdent", "fmtRevCell", "fmtRevLocal", "revTitle",
  line(/^function scSrcName[^\n]*/m) + FRONT_CONSTS + fn("coFundSrc") + fn("coBoardRow") + fn("coFundLineHTML") + fn("coFundSrcHTML") + fn("coFundTabHTML") + "\nreturn { coFundTabHTML, coFundLineHTML };")(
  { rows }, [], {}, esc, num, fmtCap, (c) => (c >= 0 ? "+" + c.toFixed(2) + "%" : "(" + Math.abs(c).toFixed(2) + "%)"), (p) => p.toFixed(2), revKit.fmtRevCell, revKit.fmtRevLocal, revKit.revTitle);
test("FUNDAMENTALS embeds the Station's fundamentals shell under one line of the Hub's own numbers", () => {
  const html = fundKit([{ t: "MU", price: 157.2, c: -1.25, rev: 90274000000, revAsOf: 1789884421, mc: 1041730560000 }]).coFundTabHTML("MU");
  assert.match(html, /<iframe class="sc-cofr__frame" id="coFundFrame"[^>]*src="https:\/\/station\.scintillahub\.ai\/station-shells\/fundamentals-v1\/\?t=MU"/);
  const ln = html.slice(0, html.indexOf("<iframe"));
  assert.match(ln, /<i>PRICE<\/i>157\.20/);
  assert.match(ln, /class="sc-cofl__c dn"[^>]*><i>DAY<\/i>\(1\.25%\)/, "down in red");
  assert.match(ln, /<i>REVENUE TTM<\/i>\$90\.3B/);
  assert.match(ln, /<i>MKT CAP<\/i>\$1\.0T/);
  /* H2 — which numbers are Massive and which are FMP, with FMP's write date, on the screen */
  assert.match(ln, /<i>PRICE · DAY<\/i>FMP · once a minute &nbsp;·&nbsp; <i>FUNDAMENTALS<\/i>FMP · updated Sep \d+, 2026/);
  const tsm = fundKit([{ t: "TSM", price: 300, c: 0.5, rev: null, revCcy: "TWD", revLocal: 4450400000000, mc: 1.5e12 }]).coFundTabHTML("TSM");
  assert.match(tsm, /<i>REVENUE TTM<\/i>TWD 4\.5T/, "one company, its own currency, written with its code");
  const none = fundKit([]).coFundTabHTML("ZZZZ");
  assert.equal((none.match(/<i>[A-Z ]+<\/i>—/g) || []).length, 4, "a ticker the board does not hold says absent in all four — the line is never empty");
});

/* ── HF-5 · LIKED / FAVORITES / RADAR ───────────────────────────────────────────────────────── */
const pure = new Function(LISTS_SRC + fn("listApply") + fn("listRowsFor") + fn("listsFromRows") + "\nreturn { LIST_COHS, isListCoh, listApply, listRowsFor, listsFromRows };")();
test("the strip reads ⊙ RADAR · ★ FAVORITES · ♥ LIKED (H2: radar leftmost); LIKED keeps the FAV key so every scope rule still applies", () => {
  const strip = new Function("S", "COHORTS", fn("cohStripHTML") + "\nreturn cohStripHTML();")({ coh: "RADAR" }, [["MEGACAP", "MEGACAP"]]);
  const tabs = [...strip.matchAll(/data-key="([^"]+)">([^<]+)</g)].map((m) => m[1] + "=" + m[2]);
  assert.deepEqual(tabs.slice(0, 4), ["RADAR=⊙ RADAR", "FAVORITES=★ FAVORITES", "FAV=♥ LIKED", "ALL=ALL"]);
  assert.match(strip, /sc-coh--fav sc-coh--radar is-active" data-act="coh" data-key="RADAR"/);
  for (const ink of ["--ink-radar:#A0A8B8", "--ink-favs:#B8B0A0", "--ink-liked:#B4A4AC"]) assert.ok(page.includes(ink), ink);
  assert.deepEqual(Object.keys(pure.LIST_COHS), ["FAV", "FAVORITES", "RADAR"]);
  assert.match(page, /pg\("hub_favorites\?select=ticker"\)/, "LIKED is still hub_favorites");
});
test("positions are append order from 1, a removal closes the gap, and a name is never on a list twice", () => {
  let l = [];
  for (const t of ["MU", "nvda", "AMD"]) l = pure.listApply(l, t, true);
  assert.deepEqual(l, ["MU", "NVDA", "AMD"]);
  assert.deepEqual(pure.listApply(l, "MU", true), l, "adding a present name changes nothing");
  l = pure.listApply(l, "NVDA", false);
  assert.deepEqual(pure.listRowsFor("radar", l, "T").map((r) => [r.position, r.ticker]), [[1, "MU"], [2, "AMD"]], "compacted: no gap at 2");
  const rows = [{ list: "radar", position: 2, ticker: "AMD" }, { list: "favorites", position: 1, ticker: "mu" },
    { list: "radar", position: 1, ticker: "MU" }, { list: "radar", position: 3, ticker: "AMD" }, { list: "scratch", position: 1, ticker: "X" }];
  assert.deepEqual(pure.listsFromRows(rows), { favorites: ["MU"], radar: ["MU", "AMD"] },
    "position order; a mid-write duplicate counts once; the Station's other lists are not ours");
});

function listsHarness(stored, fav) {
  const calls = [];
  const S = { coh: "ALL", fav: fav.slice() };
  const pg = async (path) => { calls.push(["GET", path]); return stored.map((r) => Object.assign({}, r)); };
  const fetch = async (url, o) => { calls.push([o.method, url, o.body ? JSON.parse(o.body) : null, o.headers.Prefer || null]); return { ok: true, status: 201 }; };
  const favToggles = [];
  const api = new Function("S", "pg", "fetch", "SB", "ANON", "restartFeed", "updateBoard", "el", "LEFT_T", "toggleFav", "console",
    LISTS_SRC + fn("listApply") + fn("listRowsFor") + fn("listsFromRows") + fn("coListsRepaint") + fn("listsRepaint") +
    fn("listsLoad") + fn("listRefused") + fn("listFailKind") + fn("listFailLine") + fn("listNoteShow") + fn("listNoteClear") +   /* HC1 (6 Oct) — a refused write says so; these writes are all taken, so no line is ever shown here */
    fn("listStore") + "let LIST_WRITES = Promise.resolve();\n" + fn("listIntent") + fn("toggleList") +
    "\nreturn { LISTS, toggleList, listIntent, listsLoad, done: () => LIST_WRITES };")(
    S, pg, fetch, "https://sb.invalid", "anon", () => calls.push(["restartFeed"]), () => {}, () => null, null,
    (t) => { favToggles.push(t); S.fav = S.fav.includes(t) ? S.fav.filter((x) => x !== t) : S.fav.concat([t]); }, { error() {} });
  return { api, calls, S, favToggles };
}
test("a toggle is an intent applied to what is stored NOW: another device's (or the Station's) change is kept", async () => {
  /* this device read RADAR = [MU]; since then the Station's SAVE AS RADAR stored [MU, AMD] */
  const h = listsHarness([{ list: "radar", position: 1, ticker: "MU" }, { list: "radar", position: 2, ticker: "AMD" }], ["MU", "AMD", "NVDA"]);
  h.api.LISTS.radar = ["MU"];
  await h.api.toggleList("radar", "NVDA");
  await h.api.done();
  const post = h.calls.find((c) => c[0] === "POST"), del = h.calls.find((c) => c[0] === "DELETE");
  assert.ok(post && del && h.calls.indexOf(post) < h.calls.indexOf(del), "upsert first, trim second: the list is never empty mid-write");
  assert.equal(post[1], "https://sb.invalid/rest/v1/station_lists?on_conflict=list,position");
  assert.equal(post[3], "resolution=merge-duplicates,return=minimal");
  assert.deepEqual(post[2].map((r) => [r.list, r.position, r.ticker]), [["radar", 1, "MU"], ["radar", 2, "AMD"], ["radar", 3, "NVDA"]]);
  assert.ok(post[2].every((r) => typeof r.updated_at === "string"));
  assert.equal(del[1], "https://sb.invalid/rest/v1/station_lists?list=eq.radar&position=gt.3");
  assert.deepEqual(h.api.LISTS.radar, ["MU", "AMD", "NVDA"], "the screen ends on what is stored");
});
test("adding to a subset likes the name too; a liked name is not liked twice", async () => {
  const h = listsHarness([], ["MU"]);
  await h.api.toggleList("favorites", "TSM");
  await h.api.done();
  assert.deepEqual(h.favToggles, ["TSM"], "not liked → liked");
  assert.deepEqual(h.S.fav, ["MU", "TSM"]);
  await h.api.toggleList("radar", "MU");
  await h.api.done();
  assert.deepEqual(h.favToggles, ["TSM"], "already liked → left alone");
});
test("removing from a subset closes the gap in the store", async () => {
  const h = listsHarness([{ list: "favorites", position: 1, ticker: "MU" }, { list: "favorites", position: 2, ticker: "AMD" }, { list: "favorites", position: 3, ticker: "TSM" }], ["MU", "AMD", "TSM"]);
  h.api.LISTS.favorites = ["MU", "AMD", "TSM"];
  await h.api.toggleList("favorites", "MU");
  await h.api.done();
  const post = h.calls.find((c) => c[0] === "POST"), del = h.calls.find((c) => c[0] === "DELETE");
  assert.deepEqual(post[2].map((r) => [r.position, r.ticker]), [[1, "AMD"], [2, "TSM"]]);
  assert.match(del[1], /position=gt\.2$/);
});
test("unliking takes the name off FAVORITES and RADAR (a subset holds only liked names)", () => {
  const tf = fn("toggleFav");
  assert.match(tf, /if \(!S\.fav\.includes\(t\)\) SUB_LISTS\.forEach\(\(l\) => \{ if \(LISTS\[l\]\.includes\(t\)\) listIntent\(l, t, false\); \}\);/);
});
test("the lists are read at load and every 5 minutes; a changed list on screen re-pulls the board", async () => {
  assert.match(page, /\nlistsLoad\(\); setInterval\(listsLoad, 300000\);/);
  const h = listsHarness([{ list: "radar", position: 1, ticker: "AMD" }], ["AMD"]);
  h.S.coh = "RADAR";
  await h.api.listsLoad();
  assert.deepEqual(h.api.LISTS.radar, ["AMD"]);
  assert.ok(h.calls.some((c) => c[0] === "restartFeed"), "the RADAR board follows the stored list");
});
test("FAVORITES and RADAR scope the board, news and earnings like LIKED does", () => {
  const COHSETS = { MEGACAP: new Set(["AAPL"]) };
  const src = LISTS_SRC + fn("boardScopeHas") + "\nlet BOARD_SNAPSHOT = null;\n" + line(/const BOARD_SNAPSHOT_MAX_AGE_MS = [^\n]*/) +
    fn("scopeRowsFromSnapshot") + fn("scopeItems") + "\nreturn { LISTS, set: (s) => { BOARD_SNAPSHOT = s; }, scopeRowsFromSnapshot, scopeItems };";
  const api = new Function("COHSETS", "cohKey", "S", src)(COHSETS, (k) => k, { fav: ["NBIS", "AMD"] });
  api.LISTS.radar = ["AMD"];
  api.set({ at: Date.now(), rows: [{ t: "AAPL" }, { t: "AMD" }, { t: "NBIS" }], cohByT: {} });
  assert.deepEqual(api.scopeRowsFromSnapshot("RADAR", ["NBIS", "AMD"]).map((r) => r.t), ["AMD"]);
  assert.deepEqual(api.scopeRowsFromSnapshot("FAV", ["NBIS", "AMD"]).map((r) => r.t), ["AMD", "NBIS"], "LIKED unchanged");
  assert.deepEqual(api.scopeItems([{ ticker: "AMD" }, { ticker: "NBIS" }], "RADAR", "", ["NBIS", "AMD"], COHSETS).map((n) => n.ticker), ["AMD"]);
  const nq = new Function("S", "NEWS_SEL", "encodeURIComponent", LISTS_SRC + fn("newsQueryFor") + "\nreturn { LISTS, newsQueryFor };")({ fav: ["MU"] }, "select=x", encodeURIComponent);
  assert.equal(nq.newsQueryFor("FAVORITES"), null, "an empty list pulls nothing (never an unscoped read)");
  nq.LISTS.favorites = ["MU", "TSM"];
  assert.equal(nq.newsQueryFor("FAVORITES"), "news?ticker=in.(MU,TSM)&select=x");
});
test("every board row and the company view carry ♥ ★ ◎; a list click never opens the company page", () => {
  const ctl = new Function("S", "esc", LISTS_SRC + fn("listCtlHTML") + "\nreturn { LISTS, listCtlHTML };")({ fav: ["MU"] }, esc);
  ctl.LISTS.radar = ["MU"];
  const row = ctl.listCtlHTML("MU", "row");
  assert.match(row, /class="sc-star is-fav" aria-pressed="true"[^>]*data-act="star" data-t="MU"><span class="sc-star__on">♥/, "♥ is the existing star mechanism");
  assert.match(row, /class="sc-lst sc-lst--favorites" aria-pressed="false"[^>]*data-act="lst" data-l="favorites" data-t="MU">☆</);
  assert.match(row, /class="sc-lst sc-lst--radar is-on" aria-pressed="true"[^>]*data-act="lst" data-l="radar" data-t="MU">◉</);
  assert.match(ctl.listCtlHTML("MU", "co"), /^<span class="sc-lists sc-lists--co" id="coLists">/);
  assert.match(fn("boardRowsHTML"), /listCtlHTML\(d\.t, "row"\)/);
  assert.match(fn("coIdentLists"), /tk\.insertAdjacentHTML\("afterend", listCtlHTML\(LEFT_T, "co"\)\)/, "company view: beside the pinned ticker");
  /* 27 Sep — the ident moved into the header title; renderLeftPanel hands it to ONE painter, which still carries
     the ♥ ★ ◎ beside the pinned ticker in both places the ident can live (header title, or the old bar with the tape off). */
  assert.match(fn("renderLeftPanel"), /\n  identPaint\(\);\n/);
  assert.match(fn("identPaint"), /ib\.innerHTML = leftIdentHTML\(identBarData\(\)\);\n    coIdentLists\(ib\);/);
  assert.match(fn("identPaint"), /if \(on\) coIdentLists\(h\);/);
  assert.doesNotMatch(fn("leftHeadHTML"), /listCtlHTML/, "not in the tab header: the tabs keep their room");
  assert.match(page, /case "lst":\s+e\.preventDefault\(\); e\.stopPropagation\(\); toggleList\(a\.dataset\.l, a\.dataset\.t\); break;/);
});
