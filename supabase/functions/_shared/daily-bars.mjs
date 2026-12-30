// daily-bars.mjs: many names' daily bars in a few reads (29 Dec 2026, MKT-20261229-01).
// Supabase lets one run of a function call other functions 30 times a minute. One read per name was 590 calls and all but the first
// 29 were refused; this is one call per 100 names. The same route (/candles-multi) exists on the old Fly service, so either works.
export const GROUP = 100;
export const groupsOf = (names, n = GROUP) => Array.from({ length: Math.ceil(names.length / n) }, (_, i) => names.slice(i * n, i * n + n));

// → { SYM: { bars, failed } }.  failed = the read itself did not answer (state unknown).  bars [] with failed null = the service
// answered and has no bars for that name (delisted, or not a name it serves): a known state, not a failure.
export async function readDaily(chartGet, names, limit, pause = 1500) {
  const path = "/candles-multi?symbols=" + names.map(encodeURIComponent).join(",") + "&tf=1d&limit=" + limit;
  let why = "";
  for (let k = 0; k < 2; k++) {
    try {
      const got = (await chartGet(path)).candles || {};
      return Object.fromEntries(names.map((s) => [s, { bars: (got[s] && got[s].series) || [], failed: null }]));
    } catch (e) { why = String((e && e.message) || e).slice(0, 80); if (!k) await new Promise((r) => setTimeout(r, pause)); }
  }
  return Object.fromEntries(names.map((s) => [s, { bars: [], failed: why || "no answer" }]));
}
