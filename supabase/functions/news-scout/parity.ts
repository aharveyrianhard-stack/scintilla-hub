// Parity check for story.ts (not deployed, not imported by index.ts): replays a week of notify_stream rows the way news-scout now
// works (memory = Headlines cards + news-scout's own cards that were sent, 12 h) and writes which cards it would skip.
// deno run --allow-read --allow-write parity.ts <rows.json> <scout-sources.txt> <out.json>   (rows: id, at, ticker, title, source)
import { cardOf, sameAs, STORY_H, type StoryCard } from "./story.ts";
const [ROWS, SC, OUT] = Deno.args;
const SCOUT = new Set(Deno.readTextFileSync(SC).trim().split("|"));
const rows = (JSON.parse(Deno.readTextFileSync(ROWS)) as Array<Record<string, string | number>>).sort((a, b) => String(a.at) < String(b.at) ? -1 : String(a.at) > String(b.at) ? 1 : Number(a.id) - Number(b.id));
const sent: Array<StoryCard & { t: number }> = [], skips: Record<string, number> = {}; let n = 0;
for (const r of rows) {
  if (r.source !== "Headlines" && !SCOUT.has(String(r.source))) continue;
  const c = cardOf(r); if (!c) continue;
  const card = { ...c, t: Math.floor(Date.parse(String(r.at).slice(0, 19) + "Z") / 1000) };
  if (r.source === "Headlines") { sent.push(card); continue; }
  n++;
  const d = sameAs(card.syms, card.title, sent.filter((m) => card.t - STORY_H * 3600 <= m.t && m.t <= card.t));
  if (d) skips[String(r.id)] = Number(d.id); else sent.push(card);
}
Deno.writeTextFileSync(OUT, JSON.stringify(skips)); console.log("typescript:", Object.keys(skips).length, "skips of", n, "news-scout cards");
