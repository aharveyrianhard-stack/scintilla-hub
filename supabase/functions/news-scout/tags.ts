// 24 Dec 2026 (coordinator). THE COMPANY ON THE CARD MUST BE THE ONE THE HEADLINE IS ABOUT.
// The markets session found two of this morning's phone cards under the wrong name: Barron's "4 Reasons Why Nvidia's Biggest Fan on Wall
// Street Cut His Stock Target" went out as TGT (FMP's latest list tagged Target Corp. for the words "Stock Target"), and "Robinhood Stock Is
// Rising After It Made the Most Tesla Move Imaginable" went out as TSLA. FMP's own per-company search tags both articles twice (TGT + NVDA,
// TSLA + HOOD), but its latest list, which the scout reads, carries ONE symbol. The press wires in the week to 24 Dec had more:
// "Sherritt Completes Interim Financing..." as S (SentinelOne; Sherritt is S on Toronto), "Southern Cross Gold..." and "Koryx ... Southern
// Namibia" as SO, "Buffalo Potash ... First Production Target" as TGT, "Onramp Issues Year-End Report..." as ONTO, "TOKEN CAT LIMITED..." as CAT.
// Rules, only on a story that names one of our companies (so no card is ever added, only relabelled or dropped):
//   SUBJECT    a desk headline that starts "<one of our companies> Stock|Shares" is about the companies it names that way ("Nvidia Stock Gains,
//              Walmart Stock Declines" = NVDA · WMT): they become the card's names.
//   NOT NAMED  for the tickers FMP mixes up (LOOKALIKE, and DOW), one that neither the headline nor FMP's summary names gives way to the
//              companies the headline names, if any. Not for other tickers: "The surprise loser of the Nvidia scandal could be Europe's most
//              valuable company" is ASML's story, as FMP says, without naming it.
//   LOOKALIKE  the tickers FMP mixes up (LOOKALIKE below) stay only when the story names that company; a press release keeps no other check,
//              because a company's own release does not always name it in its first lines (Regeneron's "Cemdisiran and Pozelimab ...").
// A story whose every company was dropped is not carded (it is about none of ours). Switch: app_config news_tag_check = '1'.

export type Profile = { ticker: string; name: string | null; is_etf?: boolean | null; is_fund?: boolean | null };
type Alias = { a: string; re: RegExp; plain: boolean };
type Entry = { fund: boolean; tick: RegExp; paren: RegExp | null; bare: RegExp | null; aliases: Alias[]; first: RegExp | null };
export type Names = Map<string, Entry>;

// the tickers FMP's latest list gives other companies (another exchange's ticker, a word in a name): only these names count for them
export const LOOKALIKE: Record<string, string[]> = {
  S: ["SentinelOne"], SO: ["Southern Company", "Southern Co", "Georgia Power", "Alabama Power", "Mississippi Power", "Southern Power", "Southern Nuclear", "Nicor Gas"],
  TGT: ["Target"], ONTO: ["Onto Innovation", "Onto"], CAT: ["Caterpillar"], C: ["Citigroup", "Citi", "Citibank"], D: ["Dominion Energy", "Dominion"],
  F: ["Ford Motor", "Ford"], P: ["Everpure", "Pure Storage"], T: ["AT&T"], ON: ["onsemi", "Onsemi", "ON Semiconductor", "ON Semi"],
};
// names that replace the listed company name (the listed one is a plain word or a common one: "Dow" is the Dow Jones, "U.S." is everywhere)
// on press releases only: "S&P Dow Jones Indices and Kalshi Launch..." came as DOW; a desk story says "Dow to begin evaluating..." for Dow Inc.
export const WIRE_LOOKALIKE = new Set(["DOW"]);
export const ONLY: Record<string, string[]> = { ...LOOKALIKE, DOW: ["Dow Inc", "Dow Chemical"], USB: ["U.S. Bancorp", "US Bancorp"], WMB: ["Williams Companies", "Williams Cos"] };
// brands and the names desks use, where the listed company name is not what a headline says
export const BRANDS: Record<string, string[]> = {
  GOOG: ["Google", "Alphabet", "YouTube", "Waymo", "DeepMind"], GOOGL: ["Google", "Alphabet", "YouTube", "Waymo", "DeepMind"],
  META: ["Meta", "Facebook", "Instagram", "WhatsApp", "Zuckerberg"], AMZN: ["Amazon", "AWS", "Zoox", "Kuiper"], MSFT: ["Microsoft", "Azure", "Xbox", "LinkedIn"],
  AAPL: ["Apple", "iPhone"], NVDA: ["Nvidia", "Jensen Huang"], TSLA: ["Tesla", "Cybercab"], LLY: ["Lilly", "Eli Lilly"], DIS: ["Disney", "ESPN", "Pixar"],
  JPM: ["JPMorgan", "JPMorganChase", "JP Morgan", "J.P. Morgan", "Jamie Dimon"], BAC: ["Bank of America", "BofA"], BNY: ["BNY", "Bank of New York"],
  GS: ["Goldman"], MS: ["Morgan Stanley"], WFC: ["Wells Fargo"], SCHW: ["Schwab"], "BRK-B": ["Berkshire", "Buffett"],
  SMCI: ["Supermicro", "Super Micro"], TSM: ["TSMC", "Taiwan Semiconductor"], AMD: ["AMD"], AVGO: ["Broadcom"], INTC: ["Intel"], MU: ["Micron"], SNDK: ["Sandisk", "SanDisk"],
  PG: ["P&G", "Procter"], TMUS: ["T-Mobile"], VZ: ["Verizon"], KO: ["Coca-Cola", "Coke"], PEP: ["PepsiCo", "Pepsi"],
  SPCX: ["SpaceX", "Starlink", "Starship"], BA: ["Boeing"], RTX: ["Raytheon", "Pratt & Whitney", "Collins Aerospace"], LMT: ["Lockheed"], NOC: ["Northrop"], GD: ["Gulfstream"],
  GE: ["GE Aerospace"], GEV: ["GE Vernova"], GEHC: ["GE HealthCare", "GE Healthcare"], WMT: ["Walmart", "Sam's Club"], COST: ["Costco"],
  XYZ: ["Block", "Square", "Cash App", "Afterpay"], MSTR: ["MicroStrategy", "Saylor"], NBIS: ["Nebius"], HOOD: ["Robinhood"],
  PYPL: ["PayPal", "Venmo"], AXP: ["American Express", "Amex"], UNH: ["UnitedHealth", "Optum"], CVS: ["Aetna"], ELV: ["Elevance", "Anthem"], CI: ["Evernorth"],
  XOM: ["Exxon", "ExxonMobil"], SLB: ["Schlumberger"], CMCSA: ["NBCUniversal", "Peacock"], WBD: ["Warner Bros", "HBO"], FOXA: ["Fox News"],
  MDLZ: ["Mondelez"], KDP: ["Keurig"], P: ["Pure Storage"], WDC: ["Western Digital"], STX: ["Seagate"], MRVL: ["Marvell"], PDD: ["Temu", "Pinduoduo"],
  GM: ["GM"], DAL: ["Delta"], UPS: ["UPS"], NEE: ["Florida Power & Light"], MO: ["Marlboro"], MTCH: ["Tinder"], SNAP: ["Snapchat"], EAT: ["Chili's"],
  RKLB: ["Rocket Lab"], FIX: ["Comfort Systems"], LYV: ["Live Nation"], TTWO: ["Take-Two"], GWW: ["Grainger"], CDNS: ["Cadence"], SFNC: ["Simmons Bank"],
  MAR: ["Marriott"], HLT: ["Hilton"], DELL: ["Dell"], NKE: ["Nike"], SHW: ["Sherwin Williams"], HIMS: ["Hims & Hers"], REGN: ["Regeneron"], VRTX: ["Vertex"], MMM: ["3M"], DPZ: ["Domino's"], XPEV: ["Xpeng"], ARGX: ["Argenx"],
};
// a name that FMP's tag alone does not confirm: "Amazon's $360 Target Faces...", "China's Retaliation Target Might Be Marvell's $115 Billion Deal"
export const TIGHT = new Set(["Target"]);
const NOT_AT_START = /^\s+([Pp]rice|[Dd]ate|[Rr]ange|[Zz]one|[Aa]udience|[Mm]arket|[Hh]it|[Ll]ist|[Aa]reas?|[Ee]nrollment)\b/;
// names that are also plain words: "price target", "Investment Strategy", "Trade Block", "the Oracle of Omaha"
export const PLAIN = new Set(["Target", "Block", "Square", "Strategy", "Arm", "Snap", "Visa", "Toast", "Progressive", "Coherent", "Credo", "Corning", "Delta",
  "Oracle", "Booking", "Peacock", "Match", "Constellation", "Dominion", "Travelers", "Onto", "Lucid", "Vertex", "Cadence", "Monster"]);
const SUFFIX = /(,?\s+(Inc\.?|Incorporated|Corporation|Corp\.?|Company|Co\.?|Companies|Holdings?|Group|Ltd\.?|Limited|Lt|plc|N\.V\.|S\.A\.|SE|AG|Oyj|PBC|LLC|L\.P\.|Class [A-C]( Comm?o?n?( Stock)?)?|Common Stock|Comm|Common Sto|American Depositary Shares|American De|ADR|Bancorp|Trust))+\.?$/i;
export function shortName(n: string) {
  let s = String(n || "").replace(/\s*\(.*?\)\s*/g, " ").replace(/^The\s+/i, "").trim(), prev = "";
  while (prev !== s) { prev = s; s = s.replace(SUFFIX, "").replace(/[\s,.]+$/, "").replace(/\s+(and|&)$/i, "").trim(); }
  return s;
}
const FIRST_STOP = new Set(["First", "General", "American", "Applied", "Advanced", "Analog", "Boston", "Charles", "Digital", "Energy", "Extra", "Global", "Capital",
  "International", "National", "United", "Union", "Western", "Southern", "Northern", "Texas", "Royal", "Public", "Johnson", "Waste", "Steel", "Super", "Ultra",
  "Vertical", "Quantum", "Planet", "Monster", "Marathon", "Martin", "Space", "Silicon", "Critical", "Intuitive", "Simon", "Cipher", "Comfort", "Constellation",
  "Consolidated", "Crown", "Booking", "Fidelity", "Philip", "Archer", "Alliant", "Tower", "Strategy", "Take", "Power", "Lithium", "Reliance", "Packaging",
  "Morgan", "Wells", "Revolution", "Illinois", "Iron", "Bank", "Live", "Home", "Real", "Gold", "Bloom", "Duke", "Ross", "Walt", "Hims"]);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const word = (a: string, flags: string) => new RegExp("(^|[^A-Za-z0-9])(" + esc(a) + ")(?![A-Za-z0-9])", flags);
export function namesFrom(profiles: Profile[]): Names {
  const m: Names = new Map();
  for (const p of profiles || []) {
    const t = p.ticker, fund = !!(p.is_etf || p.is_fund), sn = shortName(p.name || ""), al = new Set<string>();
    if (ONLY[t]) for (const b of ONLY[t]) al.add(b);
    else { if (sn.replace(/[^A-Za-z]/g, "").length >= 3) al.add(sn); for (const b of BRANDS[t] || []) al.add(b); }
    const tk = esc(t).replace(/\\\.|-/g, "[.-]?");
    // a ticker counts on a US exchange only: Sherritt's "(TSX:S)" is not SentinelOne
    const tick = new RegExp("(\\$" + tk + "\\b|\\b(NYSE|NASDAQ|Nasdaq|NYSE American|NYSE Arca|Cboe)(\\s*(GS|GM|CM|BZX))?\\s*:\\s*" + tk + "\\b)");
    const paren = t.length >= 2 ? new RegExp("\\(" + tk + "\\)") : null, bare = t.replace(/[-.]/g, "").length >= 3 ? new RegExp("\\b" + tk + "\\b") : null;
    // a one-word name, a plain word and a short capital name (AMD, AT&T) match their case; a longer name in capitals (NVIDIA) and a phrase match any case
    const aliases = [...al].map((a) => ({ a, plain: PLAIN.has(a), re: word(a, (PLAIN.has(a) || !/\s/.test(a)) && !(a.length > 4 && a === a.toUpperCase()) ? "g" : "gi") }));
    const fw = sn.split(/\s+/)[0] || "", first = !ONLY[t] && /\s/.test(sn) && /^[A-Z][a-z]{3,}$/.test(fw) && !FIRST_STOP.has(fw) && !PLAIN.has(fw) ? word(fw, "g") : null;
    m.set(t, { fund, tick, paren, bare, aliases, first });
  }
  return m;
}
const BEFORE_PLAIN = /(\$\d[\d,.]*[KMBkmb]?|\b\d[\d,.]*)\s+$|\b(price|stock|share|shares|his|her|their|its|the|a|an|new|cut|cuts|raised?|raises|lowers?|lowered|lifted|boosts?|boosted|trimmed|slashed|hits?|sets?|misses?|beats?|meets?|inflation|earnings|sales|growth|revenue|profit|margin|key|main|primary|top|next|prime|on|off|production|investment|trade|trading|our|your)\s+$/i;
const STRONG_AFTER = /^(['’]s\b|,\s+an?\s|\s+(Corp\b|Corporation|Inc\b|CEO|[Ss]tores?\b|[Ss]hares\b|[Ss]tock\b|[Ee]xecutives?\b|[Ss]aid\b|[Ss]ays\b|[Rr]eported\b|[Rr]eports\b|[Aa]nnounced\b|[Aa]nnounces\b|today\b))/;
const WEAK_AFTER = /^\s+([Ii]s|[Ww]as|[Ww]ill|[Hh]as|[Cc]uts?|[Rr]aises?|[Bb]uys|[Ss]ells|[Ss]urges?|[Jj]umps?|[Ff]alls?|[Ss]lides?|[Ss]inks?|[Rr]ises?|[Ss]oars?|[Tt]umbles?|[Rr]all(y|ies)|[Ww]arns?|[Bb]eats|[Mm]isses|[Pp]lans?|[Pp]osts?|[Pp]osted|[Tt]o (buy|sell|cut|raise|close|open|acquire|invest|launch|pay|hire|report))\b/;
// where a company is first named in a text, and how long the name is there ({at:-1} = not named)
//   loose:  confirming the tag FMP gave (also its ticker in brackets or bare, and the first word of a longer name: "Courtyard by Marriott")
//   strict: naming a company FMP did not tag (its names only; a plain word only in a company sense: "Target's", "Target Corp", "Target Cuts")
export function namedAt(ticker: string, text: string, names: Names, strict = false): { at: number; len: number } {
  const t = String(text || ""), n = names.get(ticker); let at = -1, len = 0;
  if (!n || !t) return { at, len };
  const take = (i: number, l: number) => { if (at < 0 || i < at || (i === at && l > len)) { at = i; len = l; } };
  const mt = n.tick.exec(t); if (mt) take(mt.index, mt[0].length);
  if (!strict) {
    const letters = t.replace(/[^A-Za-z]/g, ""), shouting = letters.length > 12 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.6;
    const mp = n.paren ? n.paren.exec(t) : null; if (mp) take(mp.index, mp[0].length);
    if (n.bare && !shouting) { const mb = n.bare.exec(t); if (mb) take(mb.index, mb[0].length); }
    if (n.first) { n.first.lastIndex = 0; const mf = n.first.exec(t); if (mf) take(mf.index + mf[1].length, mf[2].length); }
  }
  if (strict && n.first) { n.first.lastIndex = 0; const mf = n.first.exec(t); if (mf && STRONG_AFTER.test(t.slice(mf.index + mf[1].length + mf[2].length, mf.index + mf[1].length + mf[2].length + 40))) take(mf.index + mf[1].length, mf[2].length); }
  for (const al of n.aliases) {
    al.re.lastIndex = 0;
    for (let m = al.re.exec(t); m; m = al.re.exec(t)) {
      const i = m.index + m[1].length, l = m[2].length;
      if (al.plain) {
        const before = t.slice(Math.max(0, i - 24), i), after = t.slice(i + l, i + l + 40);
        if (!STRONG_AFTER.test(after) && (BEFORE_PLAIN.test(before) || ((strict || TIGHT.has(al.a)) && !WEAK_AFTER.test(after) && !(TIGHT.has(al.a) && !strict && i === 0 && !NOT_AT_START.test(after))))) continue;
      }
      take(i, l); break;
    }
  }
  return { at, len };
}
const SUBJECT = /^(.{2,40}?)(?:['’]s)?\s+(Stock|Shares)\b/;
function stockOf(x: string, title: string, names: Names) {
  const n = names.get(x); if (!n) return false;
  for (const al of n.aliases) { al.re.lastIndex = 0; for (let m = al.re.exec(title); m; m = al.re.exec(title)) if (/^(['’]s)?\s+(Stock|Shares)\b/.test(title.slice(m.index + m[1].length + m[2].length))) return true; }
  return false;
}
// the companies a story's card should carry; skip = every company it carried was dropped (the story is about none of ours)
export function checkTags(g: { title: string; text: string; cls: string; tickers: Set<string> }, names: Names, universe: { has(x: string): boolean }) {
  const before = [...g.tickers], why: string[] = [];
  const said = (x: string) => namedAt(x, g.title, names).at >= 0 || namedAt(x, g.text, names).at >= 0;
  const ours = (x: string) => names.has(x) && !names.get(x)!.fund && universe.has(x);
  let keep = before.slice();
  if (g.cls === "desk") {
    const m = SUBJECT.exec(g.title);
    if (m) {
      const lead = [...names.keys()].filter((x) => { if (!ours(x)) return false; const r = namedAt(x, g.title, names, true); return r.at === 0 && r.len === m[1].length; });
      if (lead.length === 1) {
        const subj = [lead[0], ...[...names.keys()].filter((x) => x !== lead[0] && ours(x) && stockOf(x, g.title, names))].slice(0, 3);
        if (subj.length !== keep.length || subj.some((x) => !keep.includes(x))) { why.push("the headline is about " + subj.join(", ")); keep = subj; }
      }
    }
    if (!why.length) {
      const unnamed = keep.filter((x) => ours(x) && (LOOKALIKE[x] || WIRE_LOOKALIKE.has(x)) && !said(x));
      if (unnamed.length) {
        const inTitle = [...names.keys()].filter((x) => ours(x) && !unnamed.includes(x)).map((x) => [x, namedAt(x, g.title, names, true).at] as [string, number])
          .filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1]).map(([x]) => x);
        if (inTitle.length) { keep = [...new Set([...keep.filter((x) => !unnamed.includes(x)), ...inTitle])].slice(0, 3); why.push("not named: " + unnamed.join(", ") + "; the headline names " + inTitle.slice(0, 3).join(", ")); }
      }
    }
  }
  if (g.cls === "desk" || g.cls === "wire") {
    // a company we hold no name for is never dropped (a short names read could otherwise empty every S, SO, TGT card)
    const odd = keep.filter((x) => names.has(x) && (LOOKALIKE[x] || (g.cls === "wire" && WIRE_LOOKALIKE.has(x))) && namedAt(x, g.title, names, g.cls === "wire").at < 0 && namedAt(x, g.text, names, g.cls === "wire").at < 0);
    if (odd.length) { keep = keep.filter((x) => !odd.includes(x)); why.push((g.cls === "wire" ? "the release" : "the story") + " does not name " + odd.join(", ")); }
  }
  const changed = why.length > 0;
  return { tickers: new Set(keep), changed, skip: changed && before.length > 0 && keep.length === 0, why: why.join("; "), before };
}
