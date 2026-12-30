/* Fly exit (29 Dec 2026, MKT-20261229-01) · THE CURRENT PRICE FROM FMP'S OWN QUOTE.
   Replaces the Fly chart API /quotes for jobs that only need a price per name (fmp-fundamentals, dossier-facts).
   Fly goes off Thu 31 Dec 21:15 ET; FMP is the paid source that stays.
   One call per 100 names (stable/batch-quote-short). If the plan refuses batch delivery (FMP lists "Bulk and Batch Delivery"
   as Ultimate-only; Premium starts 3 Jan 2027), it falls back to one stable/quote-short call per name, paced.
   A name FMP does not price is left OUT (no price rather than a stale or guessed one), as the Fly-era code did.
   fmpSym(t) gives FMP's spelling of a Hub ticker (tickers.fmp_symbol, e.g. MOG.A -> MOG-A); answers are keyed back to the Hub ticker.
   The key rides only in the request URL and never appears in a message (errors carry the route and the status only). */

const BASE = 'https://financialmodelingprep.com/stable/'
const REFUSED = (s) => s === 401 || s === 402 || s === 403 || s === 429
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function get (path, params, key, stats) {
  const u = new URL(BASE + path)
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v))
  u.searchParams.set('apikey', key)
  stats.calls++
  try {
    const r = await fetch(u, { headers: { 'User-Agent': 'scintilla-price/1.0' }, signal: AbortSignal.timeout(15000) })
    const txt = await r.text()
    stats.bytes += txt.length
    let data = null
    try { data = JSON.parse(txt) } catch (_) { data = null }
    return { status: r.status, data }
  } catch (e) {
    return { status: 0, data: null, error: String((e && e.name) || 'FETCH_FAILED') }
  }
}

/** prices for Hub tickers -> { prices: {TICKER: number}, mode: 'batch'|'single'|'none', calls, bytes, refused } */
export async function fmpPrices (tickers, key, fmpSym = (t) => t, opt = {}) {
  const stats = { calls: 0, bytes: 0 }
  const prices = {}
  const names = [...new Set((tickers || []).map((t) => String(t || '').trim()).filter(Boolean))]
  if (!names.length || !key) return { prices, mode: 'none', ...stats, refused: 0 }
  const back = {}                                  // FMP spelling -> Hub ticker
  for (const t of names) back[String(fmpSym(t)).toUpperCase()] = t
  const take = (rows) => {
    for (const q of Array.isArray(rows) ? rows : []) {
      const t = back[String((q && q.symbol) || '').toUpperCase()]
      const p = q ? +q.price : NaN
      if (t && isFinite(p) && p > 0) prices[t] = p
    }
  }
  let mode = 'batch', refused = 0
  if (!opt.forceSingle) {
    const fsyms = names.map((t) => String(fmpSym(t)))
    for (let i = 0; i < fsyms.length; i += 100) {
      const a = await get('batch-quote-short', { symbols: fsyms.slice(i, i + 100).join(',') }, key, stats)
      if (a.status === 200 && Array.isArray(a.data)) { take(a.data); continue }
      if (REFUSED(a.status) || (a.status === 200 && !Array.isArray(a.data))) { refused++; mode = 'single'; break }
    }
  } else mode = 'single'
  if (mode === 'single') {
    const gap = Math.max(0, opt.gapMs ?? 110)        // <= ~545 calls a minute, under Premium's 750
    for (const t of names) {
      if (prices[t] != null) continue
      const a = await get('quote-short', { symbol: String(fmpSym(t)) }, key, stats)
      if (a.status === 200 && Array.isArray(a.data)) take(a.data)
      else if (REFUSED(a.status)) refused++
      if (gap) await sleep(gap)
    }
  }
  return { prices, mode, calls: stats.calls, bytes: stats.bytes, refused }
}
