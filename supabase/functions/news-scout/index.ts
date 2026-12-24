// 1 Nov 2026 (coordinator). THE NEWS SCOUT. Alan: "I'm paying for all of these fucking news sources already, and I don't really ever look at it ... It's never gonna pop into my
// mind to go over to scroll through the news section ... I need my systems to notify".
// Every minute it reads FMP's newest stock headlines, press releases and market news, throws out what is not news, and hands the rest to the switchboard (public.notify_stream).
//   DROPPED        lawyer spam (class actions, "investors have opportunity"), and the content mills (Zacks, Motley Fool, 24/7 Wall St, MarketBeat, Seeking Alpha opinion, ...)
//   LEVEL 2        a real desk or a company's own press release on a name on his lists (MINE, RADAR, FAVORITES, Hub favorites); big macro words on the market desks. Macs + phone.
//   LEVEL 1        the same sources on any other name in the universe, and the rest of the market desks. Macs only, silent: the stream.
//   THROTTLE       one phone ping per name per ten minutes; the next ones on that name stay in the Mac stream.
// MEASURED over 25 Oct - 1 Nov from public.news (fmp feed, one row per headline): 112 desk + 75 wire a day across the universe, 67 + 25 of them on his names; lawyers 45, mills 589 a day.
// One FMP call per source per minute (the plan allows 3,000 a minute). Rows are copies of headlines; nothing writes to public.news.
// 20 Dec 2026 (markets session found it: one LEPAS release reached the phone as 8 cards, one per language):
//   ONE CARD PER RELEASE  a wire's language copies share one release number (GlobeNewswire .../3424846/0/de/..., Business Wire .../news/home/<n>/fr/...);
//                         they make one card, the English copy when there is one, and a copy seen in an earlier minute is not carded again.
//   NO COMPANY = FILLER   the 2 Nov rule now holds whichever FMP list a wire release comes from: it only checked the press list, so 441 wire
//                         releases naming none of our companies were carded in the week to 20 Dec (378 reached the phone: market-size forecasts, ...).
//   ONE STORY, ONE CARD   (20 Dec, also from the markets session) a card about a tracked company is skipped when the headline watch ("Headlines")
//                         or news-scout itself already carded that company with the same story in the last 12 h: 64 of 406 such cards in
//                         14-20 Dec (40 after a Headlines card, 24 after our own card from another outlet). The rule lives in story.ts, generated
//                         from the headline watch's own code so both producers judge "same story" alike; parity.ts checks they agree.
//                         Other producers' cards are not counted on purpose: an X post or a lane's ring is often unconfirmed, and a desk
//                         reporting it is news. If the read of recent cards fails, every card is sent.
// 23 Dec 2026: DESK STORIES FROM OUR OWN COLLECTOR (desk.ts). FMP's latest list tags an article with ONE symbol, and a desk story tagged with a
//                         symbol outside the universe (BNO for oil, AAAU for gold, VOO for the S&P 500) was dropped: 120 of 618 in 14-21 Dec.
//                         With app_config news_desk_fill = '1' the desk stories public.news holds on our companies are read as one more list.
// 24 Dec 2026: THE COMPANY ON THE CARD IS THE ONE THE HEADLINE IS ABOUT (tags.ts; the market session found "4 Reasons Why Nvidia's Biggest Fan
//                         on Wall Street Cut His Stock Target" on the phone as TGT and "Robinhood Stock Is Rising After It Made the Most Tesla Move
//                         Imaginable" as TSLA). With app_config news_tag_check = '1' each story that names one of our companies is checked before
//                         its level is set: relabelled, or not carded when none of the companies it carried is really in it. 30-day replay:
//                         68 of 3,448 cards change, all read by eye. ?dry=1&tags=1 runs the check on a dry call without the switch.
import { cardOf, sameAs, STORY_H, type StoryCard } from "./story.ts";
import { deskArticles, deskQuery, DESK_WINDOW_S } from "./desk.ts";
import { checkTags, namesFrom, type Names } from "./tags.ts";
const SB =Deno.env.get("SUPABASE_URL") || "", SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const H = { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "content-type": "application/json" };
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const FMP = "https://financialmodelingprep.com/stable/";
const SOURCES: Array<[string, string]> = [["stock", "news/stock-latest?page=0&limit=100"], ["press", "news/press-releases-latest?page=0&limit=50"], ["market", "news/general-latest?page=0&limit=50"]];
const MAX_AGE_S = 45 * 60, THROTTLE_MIN = 10;

export const DESK = new Set(["reuters.com", "cnbc.com", "wsj.com", "barrons.com", "marketwatch.com", "benzinga.com", "businessinsider.com", "techcrunch.com", "investors.com", "nytimes.com", "foxbusiness.com", "ft.com", "bloomberg.com", "theguardian.com", "news.sky.com", "apnews.com", "axios.com", "theinformation.com"]);
export const WIRE = new Set(["businesswire.com", "globenewswire.com", "prnewswire.com", "newsfilecorp.com", "feeds.newsfilecorp.com", "thenewswire.com", "accesswire.com", "accessnewswire.com"]);
const VIDEO_DESKS = /bloomberg|cnbc|yahoo finance/i;
// Alan, 1 Nov: "why do I have to sign into Wall Street Journal? I don't have Wall Street Journal." FMP gives the headline and a short summary, not the article. These sites wall it, so the card opens that summary.
export const WALLED = new Set(["wsj.com", "barrons.com", "marketwatch.com", "ft.com", "bloomberg.com", "nytimes.com", "theinformation.com", "investors.com", "businessinsider.com"]);
const READ_PAGE = "https://station.scintillahub.ai/notify/read.html";
export const LAWYERS = /(class action|lead plaintiff|securities (fraud|litigation|investigation|class)|shareholder (alert|investigation|rights|class)|investor (alert|deadline|notice)|investors? (have|has|face|should|are encouraged|who (lost|suffered|purchased|bought))|law (firm|offices)|\bLLP\b|encourages? .{0,80}(investors|shareholders)|on behalf of (investors|shareholders)|fraud investigation|deadline (alert|reminder)|investigation notice|\b(kaplan fox|suewallst|rosen|pomerantz|levi & korsinsky|faruqi|bragar|hagens berman|schall|kessler topaz|robbins geller|bernstein liebhard|gross law|glancy|howard g\. smith|kirby mcinerney|sbs law|bronstein|portnoy|block & leviton|holzer|johnson fistel|berger montague|edelson|kaskela|halper sadeh|ademi|monteverde)\b)/i;
export const BIG_MACRO = /\b(Fed|FOMC|Powell|Warsh|Hassett|CPI|PCE|payrolls?|jobs report|GDP|tariffs?|Treasury yields?|OPEC|Hormuz|recession|rate (cut|hike)s?|inflation)\b/;
// a column, not news: it stays in the Mac stream and does not ping the phone. Alan's first real phone ping was "Stock of the Day: Is Palantir Breaking Support?"
export const COLUMN = /(\?\s*$|^stock of the day|^top wall street analysts|^\d+ (stocks?|reasons|things)|^(should|could|what to|here's|here is|why you)\b)/i;
export const normTitle = (t: string) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// 20 Dec: the wire's own release number and the copy's language, from its address
export function release(url: string) {
  const g = /globenewswire\.com\/news-release\/\d{4}\/\d{2}\/\d{2}\/(\d+)\/\d+\/([a-z]{2}(?:-[a-z]+)?)\//i.exec(url), b = g ? null : /businesswire\.com\/news\/home\/(\d+)\/([a-z]{2}(?:-[a-z]+)?)\//i.exec(url);
  const m = g || b; return m ? { id: (g ? "gnw-" : "bw-") + m[1], lang: m[2].toLowerCase() } : null;
}
export function classOf(a: { site?: string; publisher?: string; title?: string }) {
  const site = String(a.site || "").toLowerCase().replace(/^www\./, "");
  if (!a.title || LAWYERS.test(a.title)) return null;
  if (DESK.has(site)) return "desk";
  if (WIRE.has(site)) return "wire";
  if (site === "youtube.com" && VIDEO_DESKS.test(String(a.publisher || ""))) return "video";
  return null;
}
// FMP's publishedDate is US-Eastern wall clock with no zone (news-feed measured this on 18 Sep)
const NY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const nyOffset = (t: number) => { const p: Record<string, number> = {}; for (const x of NY.formatToParts(new Date(t))) p[x.type] = +x.value; return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t; };
export function fmpEpoch(s: unknown) { const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(s || "").trim()); if (!m) { const p = Date.parse(String(s || "")); return Number.isFinite(p) ? Math.floor(p / 1000) : 0; } const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)); let t = wall - nyOffset(wall); t = wall - nyOffset(t); return Math.floor(t / 1000); }
async function pg(path: string, init: RequestInit = {}) { const r = await fetch(SB + "/rest/v1/" + path, { ...init, headers: { ...H, ...(init.headers || {}) } }); const text = await r.text(); if (!r.ok) throw new Error(path.split("?")[0] + " -> " + r.status + " " + text.slice(0, 200)); return text ? JSON.parse(text) : null; }
const rpc = (fn: string, args: Record<string, unknown> = {}) => pg("rpc/" + fn, { method: "POST", body: JSON.stringify(args) });
let cronKeyYes: { b: string; until: number } | null = null;
let namesCache: { at: number; names: Names } | null = null;   // 24 Dec: company names for tags.ts, read once an hour
async function authorized(req: Request) { const b = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""); if (!b) return false; if (b === SERVICE) return true; if (cronKeyYes && cronKeyYes.b === b && Date.now() < cronKeyYes.until) return true; try { if ((await rpc("push_cron_key_ok", { k: b })) === true) { cronKeyYes = { b, until: Date.now() + 600_000 }; return true; } } catch (_) { /* a failed lookup is a no */ } return false; }
async function sha(s: string) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return Array.from(new Uint8Array(d).slice(0, 12)).map((b) => b.toString(16).padStart(2, "0")).join(""); }

Deno.serve(async (req) => {
  if (!(await authorized(req))) return J({ error: "unauthorized" }, 401);
  try {
    const now = Math.floor(Date.now() / 1000), qs = new URL(req.url).searchParams, dry = qs.get("dry") === "1";
    const cfg = await pg("app_config?select=key,value&key=in.(FMP_KEY,fmp_enabled,news_desk_fill,news_tag_check)"); const C: Record<string, string> = {}; for (const r of cfg) C[r.key] = String(r.value || "").replace(/"/g, "").trim();
    if (!C.FMP_KEY || C.fmp_enabled !== "1") return J({ skipped: "fmp off" });
    const [fol, uni] = await Promise.all([rpc("push_followed"), pg("fmp_full_universe?select=ticker")]);
    const followed = new Set((fol || []).map((r: { ticker: string }) => r.ticker)), universe = new Set((uni || []).map((r: { ticker: string }) => r.ticker));
    const counts: Record<string, unknown> = {}; const groups = new Map<string, { source: string; title: string; url: string; site: string; text: string; t: number; cls: string; lane: string; tickers: Set<string>; lang: string; rel: string; titles: Set<string> }>();
    // one article into its group (same title, or the same wire release); the group's key when the article is taken, "" when it is not
    const add = (a: { title?: unknown; url?: unknown; site?: unknown; publisher?: unknown; text?: unknown; symbol?: unknown }, lane: string, t: number, maxAge: number) => {
      const cls = classOf(a as { site?: string; publisher?: string; title?: string }); if (!cls) return "";
      if (!t || t > now + 300 || now - t > maxAge) return "";
      const nt = normTitle(String(a.title)), rel = release(String(a.url || "")), gk = rel ? "rel|" + rel.id : nt; let g = groups.get(gk);
      if (!g) { g = { source: String(a.publisher || a.site || ""), title: String(a.title), url: String(a.url || ""), site: String(a.site || "").toLowerCase().replace(/^www\./, ""), text: String(a.text || ""), t, cls, lane, tickers: new Set(), lang: rel ? rel.lang : "", rel: rel ? rel.id : "", titles: new Set() }; groups.set(gk, g); }
      else if (rel && rel.lang === "en" && g.lang !== "en") { g.title = String(a.title); g.url = String(a.url || ""); g.text = String(a.text || ""); g.source = String(a.publisher || a.site || ""); g.lang = "en"; }   // the English copy wins
      if (rel && nt.length >= 16) g.titles.add(nt);   // each copy's title as the old cards keyed it (short ones, e.g. a Korean title that keeps only 'nev', could match another card)
      if (a.symbol) g.tickers.add(String(a.symbol));
      return gk;
    };
    await Promise.all(SOURCES.map(async ([lane, path]) => {
      const r = await fetch(FMP + path + "&apikey=" + encodeURIComponent(C.FMP_KEY), { signal: AbortSignal.timeout(12000) });
      if (!r.ok) { counts[lane] = "http " + r.status; return; }
      const rows = await r.json(), before = groups.size;   // the loop has no await: lanes never interleave inside it
      for (const a of Array.isArray(rows) ? rows : []) add(a, lane, fmpEpoch(a.publishedDate), MAX_AGE_S);
      counts[lane] = { read: Array.isArray(rows) ? rows.length : 0, kept: groups.size - before };
    }));
    // 23 Dec: desk stories our collector holds on our companies (desk.ts). After the FMP lists, so a story in both keeps FMP's own wording and adds our companies.
    const deskGk = new Set<string>(), deskKeys = new Set<string>();   // the groups this list started or added companies to, and their card keys (named in the reply)
    if (C.news_desk_fill === "1") {
      try {
        const rows = await pg(deskQuery(DESK, now)), before = groups.size;
        for (const a of deskArticles(rows || [], universe)) { const gk = add(a, "stock", a.t, DESK_WINDOW_S); if (gk) deskGk.add(gk); }
        counts.desk = { read: Array.isArray(rows) ? rows.length : 0, kept: groups.size - before, joined: deskGk.size - (groups.size - before) };
      } catch (e) { counts.desk = "error " + String(e).slice(0, 160); }   // a failed read never holds back the FMP cards
    }
    // 24 Dec: the names that say which company a story is about (tags.ts); a failed read never holds back a card
    let names: Names | null = null; const tagN = { checked: 0, relabelled: 0, dropped: 0 }, tagDropped: string[] = [], tagFix = new Map<string, string>();
    if (C.news_tag_check === "1" || (dry && qs.get("tags") === "1")) {
      try {
        if (!namesCache || Date.now() - namesCache.at > 3600000) {
          const nm = namesFrom(await pg("company_profile?select=ticker,name,is_etf,is_fund"));
          if (nm.size < 400) throw new Error("only " + nm.size + " company names");   // an empty read would drop every S, SO, TGT card
          namesCache = { at: Date.now(), names: nm };
        }
        names = namesCache.names; counts.tags = tagN;
      } catch (e) { counts.tags = "error " + String(e).slice(0, 160); }
    }
    // level by his lists; a named stock outside the universe is not on his map at all
    const out: Array<Record<string, unknown>> = [];
    for (const [nt, g] of groups) {
      let fixed = "";
      if (names && g.tickers.size && [...g.tickers].some((x) => universe.has(x))) {   // only a story on our companies: no card is ever added
        tagN.checked++;
        const r = checkTags(g, names, universe);
        if (r.skip) { tagN.dropped++; tagDropped.push(r.before.join(" · ") + " | " + g.title.slice(0, 90) + " | " + r.why); continue; }
        if (r.changed) { tagN.relabelled++; fixed = r.before.join(" · ") + " -> " + [...r.tickers].join(" · ") + " | " + r.why; g.tickers = r.tickers; }
      }
      const mine = [...g.tickers].filter((x) => followed.has(x)), known = [...g.tickers].filter((x) => universe.has(x));
      let level = 0;
      if (mine.length) level = 2; else if (known.length) level = 1;
      else if (!g.tickers.size) level = BIG_MACRO.test(g.title) ? 2 : 1;
      if (level === 2 && COLUMN.test(g.title)) level = 1;
      if (!level) continue;
      if ((g.lane === "press" || g.cls === "wire") && !g.tickers.size) continue;   // 20 Dec: whichever list it came from   // 2 Nov: a press release naming none of our companies is filler ("Crédit Agricole Brie Picardie : déclaration hebdomadaire"). Alan: "I don't want spam and filler"
      const shown = (mine.length ? mine : known).slice(0, 3);
      const key = "news|" + (await sha(g.rel ? "rel|" + g.rel : nt)), walled = WALLED.has(g.site) && !!g.text;
      if (deskGk.has(nt)) deskKeys.add(key);
      if (fixed) tagFix.set(key, fixed + " | " + g.title.slice(0, 90));
      const alt: string[] = []; for (const x of g.titles) alt.push("news|" + (await sha(x)));   // the keys its copies had before 20 Dec
      out.push({ key, summary: g.text.slice(0, 700) || null, source_url: g.url || null, level, kind: g.lane === "market" ? "macro" : g.cls === "wire" || g.lane === "press" ? "press" : "news", ticker: shown.join(" · ") || null, title: g.title.slice(0, 300), source: String(g.source).slice(0, 60), url: walled ? READ_PAGE + "?k=" + encodeURIComponent(key) : g.url, event_at: new Date(g.t * 1000).toISOString(), alt });
    }
    const tagOut = (keys: string[]) => ({ ...(tagDropped.length ? { tag_dropped: tagDropped.slice(0, 10) } : {}), ...(keys.some((k) => tagFix.has(k)) ? { tag_fixes: keys.filter((k) => tagFix.has(k)).map((k) => tagFix.get(k)) } : {}) });
    if (!out.length) return J({ counts, new: 0, ...tagOut([]) });
    const all = [...new Set(out.flatMap((o) => [String(o.key), ...(o.alt as string[])]))], seen = new Set<string>();
    for (let i = 0; i < all.length; i += 80) { const have = await pg("notify_stream?select=key&key=in.(" + all.slice(i, i + 80).map((k) => encodeURIComponent(k)).join(",") + ")"); for (const r of have || []) seen.add(r.key); }   // in pieces: the address stays short
    let fresh = out.filter((o) => !seen.has(String(o.key)) && !(o.alt as string[]).some((k) => seen.has(k))).sort((a, b) => String(a.event_at).localeCompare(String(b.event_at)));
    for (const o of fresh) delete o.alt;   // not a column
    if (!fresh.length) return J({ counts, new: 0, ...tagOut([]) });
    // one story, one card: not again when Headlines or news-scout carded this company's story in the last 12 h (story.ts)
    let same = 0; const skipped: unknown[] = [];
    const cand = fresh.map((o) => cardOf({ title: o.title, ticker: o.ticker, source: "" }));
    if (cand.some(Boolean)) {
      let mem: StoryCard[] = [];
      try {
        const since12 = new Date(Date.now() - STORY_H * 3600000).toISOString();
        const rows = await pg("notify_stream?select=id,ticker,title,source&at=gte." + encodeURIComponent(since12) + "&or=" + encodeURIComponent("(source.eq.Headlines,key.like.news|*)") + "&order=at.desc&limit=3000");
        for (const r of rows || []) { const c = cardOf(r); if (c) mem.push(c); }
      } catch (_) { mem = []; }   // a failed read never holds a card back
      const keep: typeof fresh = [];
      fresh.forEach((o, i) => {
        const c = cand[i], d = c ? sameAs(c.syms, c.title, mem) : null;
        if (d) { same++; skipped.push({ title: o.title, like: d.title, from: d.source, id: d.id }); return; }
        keep.push(o); if (c) mem.push({ ...c, source: String(o.source) });   // a story in this same batch counts too
      });
      fresh = keep;
    }
    if (!fresh.length) return J({ counts, new: 0, same, skipped, ...tagOut([]) });
    // one phone ping per name per ten minutes
    const since = new Date(Date.now() - THROTTLE_MIN * 60000).toISOString();
    const recent = await pg("notify_stream?select=ticker&level=gte.2&ticker=not.is.null&at=gte." + encodeURIComponent(since)); const busy = new Set<string>(); for (const r of recent || []) for (const x of String(r.ticker).split(" · ")) busy.add(x);
    for (const o of fresh) { if (o.level === 2 && o.ticker) { const names = String(o.ticker).split(" · "); if (names.every((x) => busy.has(x))) o.level = 1; else for (const x of names) busy.add(x); } }
    // the day's move on the first name, from the same paid feed
    const syms = [...new Set(fresh.map((o) => String(o.ticker || "").split(" · ")[0]).filter(Boolean))].slice(0, 60);
    if (syms.length) { try { const q = await (await fetch(FMP + "batch-quote?symbols=" + encodeURIComponent(syms.join(",")) + "&apikey=" + encodeURIComponent(C.FMP_KEY), { signal: AbortSignal.timeout(8000) })).json(); const pct = new Map((Array.isArray(q) ? q : []).map((r: { symbol: string; changePercentage: number }) => [r.symbol, r.changePercentage])); for (const o of fresh) { const v = pct.get(String(o.ticker || "").split(" · ")[0]); if (typeof v === "number" && Number.isFinite(v)) o.pct = Math.round(v * 100) / 100; } } catch (_) { /* a card without its percent is still a card */ } }
    if (dry) return J({ counts, dry: true, same, skipped, fresh, desk_keys: fresh.map((o) => String(o.key)).filter((k) => deskKeys.has(k)), ...tagOut(fresh.map((o) => String(o.key))) });
    for (const o of fresh) if (!("pct" in o)) o.pct = null;
    const ins = await pg("notify_stream?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify(fresh) });
    const desk_new = (Array.isArray(ins) ? ins : []).filter((r: { key: string }) => deskKeys.has(r.key)).map((r: { ticker: string; title: string; level: number }) => r.level + " " + r.ticker + " " + String(r.title).slice(0, 90));
    return J({ counts, new: Array.isArray(ins) ? ins.length : 0, level2: fresh.filter((o) => o.level === 2).length, same, skipped, ...(desk_new.length ? { desk_new } : {}), ...tagOut((Array.isArray(ins) ? ins : []).map((r: { key: string }) => r.key)) });
  } catch (e) { return J({ error: String(e).replace(/apikey=[^&\s"')]+/gi, "apikey=REDACTED").slice(0, 400) }, 500); }   // 24 Dec: a failed FMP fetch names its whole address, key included, and this reply is stored in net._http_response
});
