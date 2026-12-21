// ONE STORY, ONE CARD (20 Dec 2026). The headline watch's same-story rule, so both producers judge "the same story" the same way.
// SOURCE OF TRUTH: volume-pulse/scripts/headline_watch.py (e99e7edf, the markets session's lane). Generated from that file by
// gen_story.py next to this file, not retyped. If that rule is retuned: python3 -I gen_story.py story.ts <its commit>, then run
// parity.ts on a week of cards (it must make the same decisions as the Python rule).
// Same story = after dropping filler, outlet names, market-move words and the company's own names, CEO and ticker, the titles share
// MORE than half of the shorter one's words (at least 2), or 3+ words (a third or more) including a 2-word phrase found in both.
// A headline that brings a turn the earlier card did not have (halt, delay, cancel, lawsuit/probe, resignation, warning, takeover,
// fund-raising, short report, ban, default) is new news.
export const STORY_H = 12;
export const TRACK = new Set<string>(["AAPL", "AMAT", "AMD", "AMZN", "ANET", "ANT", "APLD", "ARM", "ASML", "AVGO", "BE", "CEG", "CIFR", "COHR", "CORZ", "CRWV", "DELL", "ETN", "GEV", "GLXY", "GOOG", "GOOGL", "HPE", "HPQ", "INTC", "IREN", "KLAC", "LITE", "LNVGY", "LRCX", "META", "MRVL", "MSFT", "MU", "NBIS", "NVDA", "ORCL", "PLTR", "QCOM", "SMCI", "SNDK", "SPCX", "STX", "TLN", "TSLA", "TSM", "VRT", "VST", "WDC", "WULF"]);
export const NAMES: Record<string, string> = {"nvidia": "NVDA", "amd": "AMD", "advanced micro": "AMD", "broadcom": "AVGO", "marvell": "MRVL", "micron": "MU", "sandisk": "SNDK", "intel": "INTC", "tsmc": "TSM", "taiwan semi": "TSM", "asml": "ASML", "applied materials": "AMAT", "lam research": "LRCX", "arista": "ANET", "arm holdings": "ARM", "qualcomm": "QCOM", "dell": "DELL", "hewlett": "HPE", "supermicro": "SMCI", "super micro": "SMCI", "lenovo": "LNVGY", "oracle": "ORCL", "coreweave": "CRWV", "nebius": "NBIS", "microsoft": "MSFT", "amazon": "AMZN", "alphabet": "GOOGL", "google": "GOOGL", "meta platforms": "META", "apple": "AAPL", "tesla": "TSLA", "spacex": "SPCX", "anthropic": "ANT", "openai": "MSFT", "chatgpt": "MSFT", "xai": "SPCX", "palantir": "PLTR", "vertiv": "VRT", "ge vernova": "GEV", "bloom energy": "BE", "constellation energy": "CEG", "vistra": "VST", "coherent": "COHR"};
export const ALIAS: Record<string, string> = {"NVDA": "jensen huang", "AMD": "lisa su", "INTC": "lip bu tan", "AVGO": "hock tan", "MU": "sanjay mehrotra", "TSM": "wei", "MSFT": "satya nadella sam altman", "GOOGL": "goog sundar pichai", "META": "meta facebook mark zuckerberg", "AMZN": "aws andy jassy jeff bezos", "AAPL": "tim cook", "TSLA": "elon musk", "SPCX": "elon musk", "ORCL": "larry ellison safra catz clay magouyrk mike sicilia", "PLTR": "alex karp", "CRWV": "michael intrator", "ANT": "dario amodei", "DELL": "michael technologies", "ARM": "rene haas", "QCOM": "cristiano amon", "SMCI": "charles liang computer", "ASML": "christophe fouquet", "ANET": "networks", "WDC": "western digital", "STX": "seagate", "KLAC": "kla", "HPQ": "hp", "IREN": "iris energy", "APLD": "applied digital", "CIFR": "cipher mining", "WULF": "terawulf", "CORZ": "core scientific", "GLXY": "galaxy digital", "ETN": "eaton", "TLN": "talen energy", "LITE": "lumentum", "CEG": "constellation"};
export const FILLER = new Set(`
2024 2025 2026 2027 2028 247wallst a about above accesswire according after again agreement agreements ahead ai all alpha also amid among an analysis
analyst analysts and announce announced announces annual any apr april are as at aug august axios back barron barrons be been before being benzinga
big biggest billion bloomberg bn breaking business but buy buying buys by can center centers centre ceo cfo chief chip chipmaker chipmakers chips
climb climbed climbs cnbc cnn co companies company consensus contract contracts corp could data datacenter day days deal deals dec december did
digitimes dip dipped dips do does dow down downgrade downgraded downgrades drop dropped drops earnings estimate estimates even exclusive exec
executive expand expanded expands expansion fall falling falls feb february fell firm first fool for forbes fourth fox friday from ft fy gain gained
gains get gets globenewswire got group gurufocus h1 h2 had has have he her here heres high higher highs his hold holdings how huge i if in inc index
insider interview into investing investingcom investor investorplace investors is it its jan january jul july jump jumped jumps jun june just key last
latest launch launched launches less live llc low lower lows ltd made major make makes many mar march market markets marketwatch may me might million
mln mn monday monkey month months more most motley much must my nasdaq neutral new news newswire next nikkei no nor not nov november now oct october
of off on only onto opinion or order orders other our out outperform over overweight partner partners partnership partnerships pct per percent plan
planned plans plc plunge plunged plunges podcast points premarket price prices prnewswire pt q1 q2 q3 q4 quarter quarterly quarters rallied rallies
rally rated rating ratings rebound rebounded rebounds record report reported reportedly reports result results reuters rise rises rising rose said
sank saturday say says second see seeking sees sell selling sells semiconductor semiconductors sep sept september set sets shall share shareholder
shareholders shares she should sign signed signs sink sinks slid slide slides sliding slip slipped slips so soar soared soaring soars some still stock
stocks street such sunday surge surged surges take takes target targets techcrunch tell tells than that the their them then there these thestreet they
third this those thursday tipranks to today told tomorrow tonight too took top trade trader traders trades trading trillion tuesday tumble tumbled
tumbles under underperform underweight unveil unveiled unveils up update updates upgrade upgraded upgrades us valuation very via video vs wall was we
wednesday week weeks were what whats when where whether which while who why will wire with would wsj yahoo year years yesterday you your zacks
`.trim().split(/\s+/));
const TURNS = (["\\b(halt|halts|halted|halting|paus(e|es|ed|ing)|suspend\\w*|freez\\w*|recall\\w*)\\b", "\\b(delay\\w*|postpon\\w*)\\b", "\\b(cancel\\w*|scrap\\w*|collaps\\w*|abandon\\w*|terminat\\w*)\\b", "\\b(sue[sd]?|suing|lawsuit\\w*|probe[sd]?|investigat\\w*|subpoena\\w*|indict\\w*)\\b", "\\b(resign\\w*|steps? down|stepping down|fired|ousted|ouster)\\b", "\\b(warn\\w*|(cuts?|lowers?|slash\\w*) (its )?(guidance|outlook|forecast))\\b", "\\b(acquir\\w*|acquisition\\w*|merger\\w*|takeover\\w*|buyout\\w*)\\b", "\\b(offering\\w*|convertible\\w*|notes due|debt sale|bond sale)\\b", "\\b(short sell\\w*|short report\\w*|hunterbrook)\\b", "\\b(ban|bans|banned|blacklist\\w*|entity list|sanction\\w*)\\b", "\\b(bankrupt\\w*|default\\w*|chapter 11)\\b"] as string[]).map((p) => new RegExp(p, "i"));

export function stem(w: string) {
  if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
  else if (w.length > 3 && w.endsWith("s") && !["ss", "us", "is"].includes(w.slice(-2))) w = w.slice(0, -1);
  for (const suf of ["ing", "ed", "e", "y"]) if (w.endsWith(suf) && w.length - suf.length >= 3) return w.slice(0, -suf.length);
  return w;
}
// per ticker: the words that just name the company (ticker, names, CEO), dropped before comparing
const OWN = new Map<string, Set<string>>();
for (const t of TRACK) OWN.set(t, new Set([t.toLowerCase()]));
const own = (t: string) => { if (!OWN.has(t)) OWN.set(t, new Set()); return OWN.get(t)!; };
for (const [n, t] of Object.entries(NAMES)) for (const w of n.split(/\s+/)) own(t).add(w);
for (const [t, n] of Object.entries(ALIAS)) for (const w of n.split(/\s+/)) own(t).add(w);
for (const [t, ws] of OWN) OWN.set(t, new Set([...ws].map(stem)));
const NAME_RE = Object.entries(NAMES).map(([k, v]) => [new RegExp("\\b" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b"), v] as const);

/** 'NVDA', 'NVDA · AMD', 'META/GOOG/GOOGL' -> the tracked tickers in it (GOOG counted as GOOGL). */
export function tickers(s: unknown) {
  const out = new Set<string>();
  for (const x of String(s || "").toUpperCase().split(/[^A-Z]+/)) if (TRACK.has(x)) out.add(x === "GOOG" ? "GOOGL" : x);
  return out;
}
/** Tracked tickers a title names: $TICKER tags or company names. */
export function named(title: string) {
  const low = title.toLowerCase(), tags = [...title.matchAll(/\$([A-Za-z]{1,5})\b/g)].map((m) => m[1]);
  for (const [re, v] of NAME_RE) if (re.test(low)) tags.push(v);
  return tickers(tags.join(" "));
}
/** A title's meaningful words, in order, for comparing two cards about ticker sym. */
export function words(title: string, sym: string) {
  const mine = OWN.get(sym) || new Set<string>(), out: string[] = [];
  for (let w of String(title).toLowerCase().match(/[a-z0-9]+/g) || []) {
    w = w.replace(/^(\d+)(b|bn|m|mn|k)$/, "$1");   // "$25B" and "$25 billion" are the same number
    if (w.length < 2 || FILLER.has(w) || (w.endsWith("s") && FILLER.has(w.slice(0, -1)))) continue;
    w = stem(w);
    if (!mine.has(w)) out.push(w);
  }
  return out;
}
const shared = (a: string[], b: string[]) => { const B = new Set(b); let n = 0; for (const x of new Set(a)) if (B.has(x)) n++; return n; };
export function sameStory(a: string[], b: string[]) {
  const n = shared(a, b), m = Math.min(new Set(a).size, new Set(b).size);
  if (n >= 2 && n * 2 > m) return true;
  if (!(n >= 3 && n * 3 >= m)) return false;
  const pa = new Set<string>(); for (let i = 0; i + 1 < a.length; i++) pa.add(a[i] + " " + a[i + 1]);
  for (let i = 0; i + 1 < b.length; i++) if (pa.has(b[i] + " " + b[i + 1])) return true;
  return false;
}
export const turns = (title: string) => new Set(TURNS.flatMap((re, i) => (re.test(title) ? [i] : [])));
export type StoryCard = { syms: Set<string>; title: string; id?: number; source?: string };
/** A notify_stream row -> its tracked companies and title, or null. Headlines cards carry the ticker in the title ("NVDA: ..."). */
export function cardOf(r: { title?: unknown; ticker?: unknown; source?: unknown; id?: unknown }): StoryCard | null {
  let t = String(r.title || ""), syms: Set<string>;
  if (r.source === "Headlines") { const i = t.indexOf(": "); const tk = i >= 0 ? t.slice(0, i) : ""; if (i >= 0) t = t.slice(i + 2); syms = tickers(tk); }
  else { syms = tickers(r.ticker); if (!syms.size) syms = named(t); }
  return syms.size ? { syms, title: t, id: Number(r.id) || 0, source: String(r.source || "") } : null;
}
/** The earlier card that already told this story about one of these companies (the closest one), or null. */
export function sameAs(syms: Set<string>, title: string, cards: StoryCard[]) {
  let best: [number, StoryCard] | null = null; const tn = turns(title), mine = tickers([...syms].join(","));
  for (const c of cards) {
    const tc = turns(c.title); if ([...tn].some((x) => !tc.has(x))) continue;
    for (const s of mine) {
      if (!c.syms.has(s)) continue;
      const a = words(title, s), b = words(c.title, s);
      if (sameStory(a, b)) { const n = shared(a, b); if (!best || n > best[0]) best = [n, c]; }
    }
  }
  return best ? best[1] : null;
}
