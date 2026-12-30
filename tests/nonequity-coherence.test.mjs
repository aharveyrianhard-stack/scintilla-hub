/* Retained non-equity quotes must not paint an invented day change on the Hub board, company view
   or tape. Runs the real helper extracted from index.html. */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const helper = html.match(/function scCoherentRetainedQuotes\(rows\) \{[\s\S]*?\n\}\n/)?.[0];
assert.ok(helper, "scCoherentRetainedQuotes must stay statically extractable");
const num = (x) => (x == null ? null : Number(x));
const scCoherentRetainedQuotes = new Function("num", helper + "return scCoherentRetainedQuotes;")(num);

test("an incoherent retained previous close is withheld; coherent and empty rows pass through", () => {
  const [cl, btc, us10y, es] = scCoherentRetainedQuotes([
    { ticker:"CLUSD", price:102.4, change:2.05, chg_pct:1.03, prev_close:81.25 },
    { ticker:"BTCUSD", price:76352.995, change:1118.022, chg_pct:0.27, prev_close:76144.99 },
    { ticker:"US10Y", price:4.695, change:null, chg_pct:null, prev_close:null },
    { ticker:"ESUSD", price:7667.25, change:60, chg_pct:-0.19, prev_close:7822.5 },
  ]);
  assert.deepEqual([cl.prev_close, cl.chg_pct, cl.change, cl.price], [null, null, null, 102.4]);
  assert.equal(cl.prev_close_withheld, "RETAINED_PREV_CLOSE_INCOHERENT");
  assert.equal(btc.prev_close, 76144.99);
  assert.equal(btc.chg_pct, 0.27);
  assert.equal(us10y.prev_close_withheld, undefined);
  assert.equal(es.chg_pct, null, "ESUSD's stored -0.19% contradicts its own -1.98% and is withheld");
});

test("every live_quotes read that carries a day change passes through the coherence helper", () => {
  const reads = (html.match(/pg\("live_quotes\?[^)]*\)[^,\n]*/g) || []).filter((r) => /chg_pct|prev_close/.test(r));
  assert.equal(reads.length, 3);
  for (const read of reads) assert.match(read, /\.then\(scCoherentRetainedQuotes\)/, read);
});

test("the tape leaves an unknown day change off instead of painting 0.00%", () => {
  const tape = html.match(/async function fetchTapeItems\(\) \{[\s\S]*?\n\}/)?.[0] || "";
  assert.doesNotMatch(tape, /\|\| 0 \}/);
  assert.match(tape, /\.filter\(\(q\) => q\.pct != null\)/);
});

test("a stored quote older than four days is dropped, so the row shows NO FEED instead of an old number (23 Sep)", () => {
  const now = Date.now();
  const rows = scCoherentRetainedQuotes([
    { ticker:"VIX", price:14.25, change:-1.74, chg_pct:-10.88, prev_close:15.99, updated_ts:"2026-08-14T23:33:50.414Z" },
    { ticker:"US10Y", price:4.695, change:null, chg_pct:null, prev_close:null, updated_ts:new Date(now - 3 * 86400e3).toISOString() },
  ]);
  assert.deepEqual(rows.map((r) => r.ticker), ["US10Y"], "August's VIX row is gone; a three-day-old row (a weekend) stays");
  assert.match(html, /live_quotes\?select=ticker,price,change,chg_pct,prev_close,updated_ts/, "the reads carry the row's age");
  assert.match(html, /const SC_MACRO_SYMS = \["VIX", "US10Y", "US5Y", "US30Y", "US3M", "DXY", "DXUSD", "CLUSD", "GCUSD", "SIUSD"\];/);
  /* M19 §B — the same URL, now through scJSONOnce so two callers asking at the same moment
     share one request. The assertion keeps its intent: the macro rows read the chart API. */
  assert.match(html, /(fetch|scJSONOnce)\(SC_CHART_API \+ "\/macro\?symbols=" \+ encodeURIComponent\(SC_MACRO_SYMS\.join\(","\)\)\)/, "the macro rows take the chart API's live quote");
});

test("the 12-second stored-price poll and the realtime channel never overwrite the live macro quote (23 Sep: VIX reverted to 14.25)", () => {
  assert.match(html, /pg\("live_quotes\?ticker=in\.\(" \+ batch \+ "\)&select=ticker,price,updated_ts"\)/);
  assert.match(html, /for \(const qq of scCoherentRetainedQuotes\(j\)\)\n\s+if \(qq && qq\.ticker && qq\.price != null && !scMacroOwned\(qq\.ticker\)\) patch\(/);
  assert.match(html, /!cryptoSet\.has\(p\.new\.ticker\) && !scMacroOwned\(p\.new\.ticker\)\) patch\(p\.new\.ticker, p\.new\.price, "LEGACY"\)/);
  assert.match(html, /function scMacroOwned\(t\) \{ return SC_MACRO_SYMS\.includes\(String\(t \|\| ""\)\.toUpperCase\(\)\); \}/);
});

test("the tape asks the provider for its own symbols, so an aged-out stored row cannot empty MACRO (23 Sep)", () => {
  assert.match(html, /if \(window\.SC_CLEAN_READS\) await scApplyProviderQuotes\(_tix, \[\.\.\.new Set\(\[\.\.\.Object\.keys\(_tix\), \.\.\.MACRO_SET, \.\.\.inComp\]\)\]\);/);
  assert.match(html, /const all = Object\.values\(_tix\)\.filter\(\(q\) => q\.price != null && inComp\.has\(q\.ticker\)\)/);
});

test("a name the source stopped serving has an emptied stored price: the row is dropped, so it reads NO FEED (29 Dec)", () => {
  const rows = scCoherentRetainedQuotes([
    { ticker:"DXUSD", price:null, change:null, chg_pct:null, prev_close:null, updated_ts:new Date().toISOString() },
    { ticker:"GCUSD", price:3565.7, change:1.5, chg_pct:0.04, prev_close:3564.2, updated_ts:new Date().toISOString() },
  ]);
  assert.deepEqual(rows.map((r) => r.ticker), ["GCUSD"]);
});

const goneFn = html.match(/function scOfficialOnto\(row\) \{[\s\S]*?\n\}\nfunction scMacroGone\(t, close\) \{[\s\S]*?\n\}\n/)?.[0];
const goneIn = (PRICES, prevClose, S, window = {}) => new Function("PRICES", "prevClose", "S", "window", goneFn + "return scMacroGone;")(PRICES, prevClose, S, window);

test("a page that is open when a macro name stops being served withdraws its price at the next macro read (29 Dec)", () => {
  assert.ok(goneFn);
  const PRICES = { DXUSD: 106.5, GCUSD: 3565 }, prevClose = { DXUSD: 106.4 }, S = { rows: [{ t:"DXUSD", nf:false, price:106.5, pc:106.4, c:0.1 }, { t:"GCUSD", nf:false, price:3565, c:0 }] };
  const gone = goneIn(PRICES, prevClose, S);
  assert.equal(gone("DXUSD"), true); assert.equal(gone("DXUSD"), false, "the board is repainted once, not every 30 seconds");
  assert.deepEqual(S.rows[0], { t:"DXUSD", nf:true, price:null, pc:null, c:null, state:"NOT_SERVED", closeOf:null });
  assert.equal(S.rows[1].price, 3565); assert.deepEqual(PRICES, { GCUSD: 3565 });
  assert.match(html, /if \(m && m\.state === "NOT_SERVED"\) \{ if \(scMacroGone\(t, m\.daily_close\)\) gone = true; continue; \}/);
});

test("a yield without a live line shows the Treasury's official close with its day, and never enters the live prices (30 Dec)", () => {
  const PRICES = { US10Y: 5.061 }, prevClose = { US10Y: 5.04 }, window = {}, S = { rows: [{ t:"US10Y", nf:false, price:5.061, pc:5.04, c:0.42 }] };
  const gone = goneIn(PRICES, prevClose, S, window), close = { price:5.07, prev_close:5.04, session_et:"2026-12-29", basis:"OFFICIAL_DAILY_CLOSE" };
  assert.equal(gone("US10Y", close), true); assert.equal(gone("US10Y", close), false, "repainted once");
  const r = S.rows[0]; assert.equal(r.nf, false); assert.equal(r.state, "OFFICIAL_DAILY_CLOSE"); assert.equal(r.price, 5.07); assert.equal(r.closeOf, "29 Dec"); assert.equal(+r.c.toFixed(3), 0.595);
  assert.deepEqual(PRICES, {}, "no live price"); assert.deepEqual(prevClose, {});
  assert.equal(gone("US10Y", { ...close, price:5.1, prev_close:5.07, session_et:"2026-12-30" }), true, "the next evening's close"); assert.equal(r.closeOf, "30 Dec");
  /* a company view that is open on the yield: the header takes the close and names it, and never keeps the last live price */
  S.coData = { t:"US10Y", name:"", price:5.061, chg:0.42 }; gone("US10Y", close); assert.equal(S.coData.price, 5.07); assert.equal(S.coData.name, "Treasury close, 29 Dec"); assert.equal(+S.coData.chg.toFixed(3), 0.595);
  assert.equal(gone("US10Y"), true, "no official close either: NO FEED"); assert.equal(r.nf, true); assert.equal(r.price, null); assert.equal(S.coData.price, null); assert.equal(S.coData.chg, null);
  /* the rows are rebuilt every 45 s from the stored tables, and a cohort switch paints from the last pull: the close is put back on them; a served line removes it */
  assert.equal(html.match(/rows\.forEach\(scOfficialOnto\)/g).length, 2, "after a rebuild, and after a cohort switch"); assert.match(html, /delete window\.SC_OFFICIAL_CLOSE\[t\]; gone = true;/); assert.match(html, /d\.closeOf \? '<i class="sc-closeof">'/);
});
