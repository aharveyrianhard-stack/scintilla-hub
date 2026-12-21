# Writes news-scout/story.ts (usage: python3 -I gen_story.py story.ts <headline_watch.py commit>): the headline watch's same-story rule, its word lists copied from the source file (not retyped).
import json, subprocess, sys, types, textwrap
SRC = "/Users/alanharvey/Claude/CLAUDE SET UP/volume-pulse/scripts/headline_watch.py"; OUT = sys.argv[1]; COMMIT = sys.argv[2]
head = open(SRC).read().split('\nwhile True:')[0]
_run = subprocess.run; subprocess.run = lambda *a, **k: types.SimpleNamespace(stdout='', returncode=0)
ns = {'__file__': SRC, '__name__': 'gen'}
try: exec(compile(head, SRC, 'exec'), ns)
finally: subprocess.run = _run
assert ns['SK'] == '' and ns['FK'] == '' and ns['MK'] == ''
assert ns['WINDOW_H'] == 12
J = lambda o: json.dumps(o, ensure_ascii=False)
filler = textwrap.fill(' '.join(sorted(ns['FILLER'])), 150, break_on_hyphens=False)
ts = f'''// ONE STORY, ONE CARD (20 Dec 2026). The headline watch's same-story rule, so both producers judge "the same story" the same way.
// SOURCE OF TRUTH: volume-pulse/scripts/headline_watch.py ({COMMIT}, the markets session's lane). Generated from that file by
// gen_story.py next to this file, not retyped. If that rule is retuned: python3 -I gen_story.py story.ts <its commit>, then run
// parity.ts on a week of cards (it must make the same decisions as the Python rule).
// Same story = after dropping filler, outlet names, market-move words and the company's own names, CEO and ticker, the titles share
// MORE than half of the shorter one's words (at least 2), or 3+ words (a third or more) including a 2-word phrase found in both.
// A headline that brings a turn the earlier card did not have (halt, delay, cancel, lawsuit/probe, resignation, warning, takeover,
// fund-raising, short report, ban, default) is new news.
export const STORY_H = {ns['WINDOW_H']};
export const TRACK = new Set<string>({J(sorted(ns['TRACK']))});
export const NAMES: Record<string, string> = {J(ns['NAMES'])};
export const ALIAS: Record<string, string> = {J(ns['ALIAS'])};
export const FILLER = new Set(`
{filler}
`.trim().split(/\\s+/));
const TURNS = ({J(ns['TURNS'])} as string[]).map((p) => new RegExp(p, "i"));
'''
ts += r'''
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
'''
open(OUT, 'w').write(ts); print('wrote', OUT, len(ts), 'bytes')
