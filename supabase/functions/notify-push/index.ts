// N2 (15 Oct 2026) — notify-push: sends one notification to every device that allowed them.
//
//   GET  ?mode=vapid                 → { publicKey }  (the application server key the page subscribes with; public by nature)
//   POST { title, body, url, key, kind }   with  Authorization: Bearer <service role key or scintilla_functions_key>
//        → sends that one message now, subject to the rules below; { sent, failed, declined, pruned }
//   POST ?mode=events                → asks the database for push_events_pending(), sends the NEWEST one (one a minute
//                                      is the rule, so one per call), logs it; { event, sent, … } or { event: null }
//   POST ?mode=test                  → "SCINTILLA · test" to every device, kind 'test', not de-duplicated
//   POST ?mode=stream                → 1 Nov: THE PHONE'S END OF THE SWITCHBOARD (public.notify_stream). Every minute: level 3 goes at once, level 2 goes outside the quiet window, at most
//                                      MAX_PER_RUN singly and the rest as one line; what waited overnight arrives as one line in the morning. Goes to every device that allowed Web Push (logo)
//                                      and, while the iPhone has not, to the ntfy app it already has (NTFY_TOPIC in this function's secrets, never printed).
//   POST ?mode=stream&dry=1          → v13: the routing plan for the waiting cards (which device and box each would go to); sends nothing, marks nothing.
//   POST ?mode=lines&id=N            → v15: what the phone says for card N ({ title, body }); sends nothing, marks nothing.
//   POST ?mode=morning               → v16: the night's level 1-2 cards, one alert per box once the night window ends (pg_cron 'notify-morning-rollup').
//   POST ?mode=morning&dry=1[&note=night] → v16: that plan (title, body, devices per box) without sending; note=night previews from the cards
//                                      the old rule left unsent, to see what a morning would have looked like.
//   v17, 20 Dec 2026 — CRITICAL: a card with critical = true goes at once at any hour, to the phone's CRITICAL app (n-critical, the database
//                                      picks it once that app is on the phone) or, until then, to its usual box with "CRITICAL · " in front
//                                      (v17.1: not when the headline already starts with CRITICAL);
//                                      unconfirmed = true starts the text with "Not confirmed yet · ".
//   v16, 20 Dec 2026 — NOTHING DROPPED AT NIGHT: a level 1-2 card that lands 22:00-06:30 New York time is held (phone_note 'morning'), not
//                                      dropped ('night'), and reaches Notification Center in that box's 06:30 alert. Level 3 still goes at once.
//   v15, 28 Nov 2026 — COMPLETE SUMMARIES: the phone's body is the headline + the first paragraph, cut at a whole sentence (summary.mjs).
//   v13, 19 Nov 2026 — THE PHONE'S BOXES: a card goes to the Home Screen app of its box (push_subscriptions.box); the all-in-one app keeps every card
//                                      whose box that same device has not added. ?mode=test takes { device, box } to reach one test device only.
//
// THE RULES (enforced here AND readable in SQL: push_can_send_now()):
//   · never more than one push a minute (push_log: a sent row in the last 60 s declines this one, logged as 'rate limit')
//   · quiet window 22:00–06:30 New York time, every day (logged as 'quiet window'; the event stays pending for the morning,
//     unless it is older than 8 h by then — push_events_pending() already drops transcripts older than 24 h and bursts of
//     other hours)
//   · one announcement per key, ever (push_log_key_sent_idx)
// SECRETS. VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT live in the function's environment (supabase secrets),
// never in the repository, never printed by this code. Deployed with --no-verify-jwt: this file checks the bearer itself,
// as grokbot-inbox does, so pg_cron and curl can call it with the functions key.
// WIRED 22 Oct 2026: pg_cron 'notify-push-events' calls ?mode=events every minute on weekdays with the Vault bearer
// (checked through public.push_cron_key_ok); the events follow Alan's lists (public.push_followed()).
import { sendPush } from "./webpush.mjs";
import { phoneBody } from "./summary.mjs";

const SB = Deno.env.get("SUPABASE_URL") || "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const FUNCTIONS_KEY = Deno.env.get("SCINTILLA_FUNCTIONS_KEY") || "";          // optional second bearer (the one pg_cron holds in Vault)
const VAPID = { publicKey: Deno.env.get("VAPID_PUBLIC_KEY") || "", privateKey: Deno.env.get("VAPID_PRIVATE_KEY") || "", subject: Deno.env.get("VAPID_SUBJECT") || "mailto:alan@scintillahub.ai" };
const H = { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "content-type": "application/json" };
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey", "access-control-allow-methods": "GET, POST, OPTIONS" };
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", ...CORS } });

async function pg(path: string, init: RequestInit = {}) {
  const r = await fetch(SB + "/rest/v1/" + path, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const text = await r.text();
  if (!r.ok) throw new Error(path.split("?")[0] + " → " + r.status + " " + text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}
const rpc = (fn: string, args: Record<string, unknown> = {}) => pg("rpc/" + fn, { method: "POST", body: JSON.stringify(args) });

/* 22 Oct (coordinator): pg_cron's bearer lives only in Vault ('scintilla_functions_key', made inside the database, never
   printed). Rather than hold a copy, the function asks the database whether a bearer is that key, and remembers a yes
   for ten minutes so the once-a-minute schedule costs one lookup in ten. */
let cronKeyYes: { b: string; until: number } | null = null;
async function authorized(req: Request) {
  const b = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!b) return false;
  if (b === SERVICE || (!!FUNCTIONS_KEY && b === FUNCTIONS_KEY)) return true;
  if (cronKeyYes && cronKeyYes.b === b && Date.now() < cronKeyYes.until) return true;
  try {
    if ((await rpc("push_cron_key_ok", { k: b })) === true) { cronKeyYes = { b, until: Date.now() + 600_000 }; return true; }
  } catch (_) { /* a failed lookup is a no */ }
  return false;
}

type Msg = { kind: string; key: string; title: string; body?: string; url?: string; at?: string; device?: string; box?: string };

/* ---- 1 Nov: the phone's end of the switchboard ---- */
const NTFY_TOPIC = Deno.env.get("NTFY_TOPIC") || "";
const MAX_PER_RUN = 40, STALE_MIN = 30;
type Row = { id: number; level: number; kind: string; ticker: string | null; title: string; body: string | null; source: string | null; url: string | null; pct: number | null; key: string; phone_box?: string | null; critical?: boolean; unconfirmed?: boolean };
const pctText = (v: number | null) => v == null ? "" : (v >= 0 ? "+" : "") + Number(v).toFixed(1) + "%";
/* 2 Nov. Alan: "Notifications on the phone are different ... It's not the same thing with the sentence and the summary ... Everything needs to match on iPhone, iMac, and MacBook Pro. Same things."
   The same card as the Macs (Scintilla.swift CardView): the name, the day's move and where it came from, then the headline, then its second line. */
function phoneLines(r: Row) {
  const isVolume = r.source === "Volume Pulse" || /^(scintilla\s*·\s*)?volume\b/i.test(r.title);
  const who = r.kind === "urth" ? "URTH" : r.kind === "system" ? "THIS MAC" : isVolume ? "VOLUME" : r.ticker || (r.level >= 3 ? "SCINTILLA" : "MARKET");
  /* v15, 28 Nov (Alan: "that summary should be complete in the space that the notification center allows. I click in and then I can see more
     detail."): the headline, then the body's first paragraph in whole sentences within 300 characters; the tap shows the whole card. */
  const title = [who, pctText(r.pct)].filter(Boolean).join(" ") + (r.source ? " · " + r.source : "");
  /* v17, 20 Dec: CRITICAL says so when it lands in an ordinary box (its own app says it with its icon); an unconfirmed card says so first.
     v17.1, 20 Dec 20:15 (markets session): not when the headline itself already starts with CRITICAL - the word once is enough */
  return { title: (r.critical && r.phone_box !== "n-critical" && !/^\s*CRITICAL\b/i.test(r.title) ? "CRITICAL · " : "") + title,
           body: (r.unconfirmed ? "Not confirmed yet · " : "") + phoneBody(r.title, r.body) };
}
type Sub = { endpoint: string; p256dh: string; auth: string; device: string | null; ua: string | null; box: string | null; url?: string };
/* 19 Nov (coordinator). THE PHONE'S BOXES. Alan, 12:33 ET (relayed): "what are we gonna do about the notification center on the phone, buddy?" The Macs file
   alerts in topic boxes; on the iPhone each Home Screen web app is its own stack in Notification Center, so each box is its own small app
   (station.scintillahub.ai/notify/b/<box>/, built by notify/b/build-boxes.py in the Station repo). The database files every card in a phone box
   (public.phone_box over public.notify_topic - re-box there, nothing to rebuild). A box app (push_subscriptions.box set) gets its box's cards; the
   all-in-one app (box null) keeps every card whose box the same device (push_subscriptions.device) has not added - so nothing arrives twice and
   nothing is lost while he adds the boxes one by one. A box app the phone has deleted answers 410 and is dropped, and its cards go back to the all-in-one. */
const BOX_CARD = (box: string) => "https://station.scintillahub.ai/notify/b/" + box + "/card.html";
function routeFor(subs: Sub[], box: string) {
  const added = new Set(subs.filter((s) => s.box === box).map((s) => s.device || ""));
  return subs.filter((s) => (s.box ? s.box === box : !added.has(s.device || "")));
}
async function sendOne(subs: Sub[], useNtfy: boolean, m: { title: string; body: string; url: string; tag: string; level: number; bodyMax?: number }) {
  let sent = 0, failed = 0; const errors: string[] = [];
  const payloads = new Map<string, string>(), at = new Date().toISOString();
  const payloadFor = (url: string) => { let p = payloads.get(url); if (!p) { p = JSON.stringify({ title: m.title.slice(0, 120), body: m.body.slice(0, m.bodyMax || 300), url, tag: m.tag, at }); payloads.set(url, p); } return p; };
  for (const s of subs) {
    try {
      const r = await sendPush(s, payloadFor(s.url || m.url), VAPID, { ttl: 3600, urgency: m.level >= 3 ? "high" : "normal", topic: null });
      const ep = "push_subscriptions?endpoint=eq." + encodeURIComponent(s.endpoint);
      if (r.status >= 200 && r.status < 300) { sent++; await pg(ep, { method: "PATCH", body: JSON.stringify({ last_ok_at: new Date().toISOString(), failures: 0, last_error: null }) }); }
      else if (r.status === 404 || r.status === 410) { await pg(ep, { method: "DELETE" }); }
      else { failed++; errors.push((s.device || "?") + " " + r.status); await pg(ep, { method: "PATCH", body: JSON.stringify({ last_error: r.status + " " + r.text.slice(0, 120), failures: 1 }) }); }
    } catch (e) { failed++; errors.push(String(e).slice(0, 60)); }
  }
  if (useNtfy && NTFY_TOPIC) {
    const r = await fetch("https://ntfy.sh/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ topic: NTFY_TOPIC, title: m.title.slice(0, 120), message: m.body.slice(0, 300) || " ", click: m.url || undefined, priority: m.level >= 3 ? 4 : 3, icon: "https://scintillahub.ai/icon-192.png" }), signal: AbortSignal.timeout(8000) }).catch((e) => ({ ok: false, status: String(e).slice(0, 50), text: async () => "" }));
    if (r.ok) sent++; else { failed++; errors.push("ntfy " + r.status); }
  }
  return { sent, failed, errors };
}
async function phoneFanOut(dry = false) {
  // every card the Macs show, one by one. At night only level 3 buzzes the phone; v16 (20 Dec, Alan: "everything has to come to the notification
  // center on the phone, bud"): the rest are HELD (phone_note 'morning') and reach Notification Center in their box's 06:30 alert (morningRollup),
  // one alert per box, not a burst of single ones. Before v16 they were marked 'night' and never sent: 559 cards in the week to 20 Dec.
  // dry (v13): the routing plan for what is waiting - nothing is sent and nothing is marked
  const quiet = await rpc("push_quiet_now");
  const stale = new Date(Date.now() - STALE_MIN * 60000).toISOString();
  if (!dry) await pg("notify_stream?phone_at=is.null&at=lt." + encodeURIComponent(stale), { method: "PATCH", body: JSON.stringify({ phone_at: new Date().toISOString(), phone_sent: 0, phone_note: "too old" }) });
  /* v14 (19 Nov 18:30 ET, Alan: "the same alert on all devices at the same time"): a new card now starts this pass the moment it lands
     (trigger notify_stream_kick_phone) as well as every minute, so runs can overlap. The real pass CLAIMS its cards
     (notify_claim_phone: FOR UPDATE SKIP LOCKED, marked 'sending'), so no two runs ever take the same card. The dry run only reads. */
  const rows: Row[] = dry
    ? await pg("notify_stream?select=id,level,kind,ticker,title,body,source,url,pct,key,phone_box,critical,unconfirmed&phone_at=is.null&order=id.asc&limit=200")
    : ((await rpc("notify_claim_phone", { p_limit: quiet ? 200 : MAX_PER_RUN })) || []);
  const done = async (ids: number[], n: number, note: string | null) => { if (ids.length && !dry) await pg("notify_stream?id=in.(" + ids.join(",") + ")", { method: "PATCH", body: JSON.stringify({ phone_at: new Date().toISOString(), phone_sent: n, phone_note: note }) }); };
  const now3 = (r: Row) => r.level >= 3 || !!r.critical;   // v17: a CRITICAL card goes at once, like level 3
  const go = quiet ? rows.filter(now3) : rows;
  if (quiet) await done(rows.filter((r) => !now3(r)).map((r) => r.id), 0, "morning");
  const subs: Sub[] = (await pg("push_subscriptions?select=endpoint,p256dh,auth,device,ua,box")) || [];
  if (!go.length) return { pending: 0, sent: 0, quiet, ...(dry ? { dry, devices: subs.map((s) => (s.device || "?") + "/" + (s.box || "all")) } : {}) };
  const iphoneOnWebPush = subs.some((s) => /iphone/i.test(String(s.ua || "") + String(s.device || "")));
  const useNtfy = !iphoneOnWebPush;
  const single = go.filter(now3).concat(go.filter((r) => !now3(r))).slice(0, MAX_PER_RUN);   // what does not fit goes on the next minute's run
  /* v14: a claimed card this run does not send goes back in the queue (never stuck as 'sending') */
  const release = async (ids: number[]) => { if (ids.length && !dry) await pg("notify_stream?id=in.(" + ids.join(",") + ")", { method: "PATCH", body: JSON.stringify({ phone_at: null, phone_note: null }) }); };
  await release(go.filter((r) => !single.includes(r)).map((r) => r.id));
  const doneIds = new Set<number>();
  let sent = 0, failed = 0; const errors: string[] = [], plan: unknown[] = [];
  try {
  for (const r of single) {
    const { title, body } = phoneLines(r);
    /* 2 Nov: a tap opens this card's own page, which goes on to the story. An iPhone Home Screen app will not reliably open another site directly from a notification (it brought back the feed). */
    const k = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(r.key)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
    const q = "?id=" + r.id + "&k=" + k, box = r.phone_box || "markets";
    const to = routeFor(subs, box).map((s) => (s.box ? { ...s, url: BOX_CARD(s.box) + q } : s));   // a box app opens the card inside itself
    if (dry) { plan.push({ id: r.id, level: r.level, box, title: r.title.slice(0, 60), to: to.map((s) => (s.device || "?") + "/" + (s.box || "all")) }); continue; }
    const res = await sendOne(to, useNtfy, { title, body, url: "https://station.scintillahub.ai/notify/card.html" + q, tag: "card-" + r.id, level: r.critical ? 3 : r.level });   // by card id: a shared tag makes the phone replace the last alert, and keys often share their first 60 characters
    sent += res.sent; failed += res.failed; errors.push(...res.errors);
    await done([r.id], res.sent, res.errors[0] || null);
    doneIds.add(r.id);
  }
  } catch (e) { await release(single.filter((r) => !doneIds.has(r.id)).map((r) => r.id)); throw e; }
  if (dry) return { dry, quiet, waiting: go.length, devices: subs.map((s) => (s.device || "?") + "/" + (s.box || "all")), plan };
  /* the phone route failing must not be silent: one card on the Macs an hour (level 1: it does not try the failing route again) */
  if (errors.length) { const hour = new Date().toISOString().slice(0, 13); await pg("notify_stream?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify([{ level: 1, kind: "ops", title: "Phone alerts are failing", body: errors[0], source: "SCINTILLA", key: "ops|phone-route|" + hour }]) }).catch(() => {}); }
  return { pending: go.length - single.length, single: single.length, sent, failed, errors: errors.slice(0, 6), via: { webPush: (subs || []).length, ntfy: useNtfy && !!NTFY_TOPIC } };
}

/* ---- v16, 20 Dec 2026: THE NIGHT'S CARDS, ONE ALERT PER BOX AT 06:30 ----
   Dispatch SCINTILLA-20261220-MKT21 (markets session). Alan: "like no matter what, it has to, everything has to come to the notification
   center on the phone, bud." Each box app gets one alert: "OVERNIGHT · 17 cards · 22:04-06:12", then the headlines newest first, one a line
   (long-press shows them all); a tap opens that box's own list, where every card is. Rows: phone_note 'morning' (held by phoneFanOut) ->
   'morning sending' (claimed, notify_claim_morning) -> 'morning roll-up' with phone_sent = devices reached; a failed send goes back to
   'morning' and the next run (every 15 min, 10:00-12:45 UTC) tries again. Rollback: staging/notify-fast-20261220/ROLLBACK.sql */
const BOX_HOME = (box: string) => "https://station.scintillahub.ai/notify/b/" + box + "/";
const ROLL_BODY_BYTES = 2800;   // Apple refuses a Web Push message over 4,096 bytes once encrypted: body <= 2,800 UTF-8 bytes keeps the whole
                                // message near 3,200 even when the headlines are Korean or Japanese (3 bytes a character); the rest is in the tap
const utf8 = (x: string) => new TextEncoder().encode(x).length;
const nyHM = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
const nyDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
function rollupText(rows: (Row & { at: string })[]) {
  const nw = [...rows].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id));   // newest first, by the card's own time
  const oldest = nw[nw.length - 1], newest = nw[0];
  const title = "OVERNIGHT · " + nw.length + (nw.length === 1 ? " card" : " cards") + " · " + nyHM(oldest.at) + (nw.length > 1 ? "–" + nyHM(newest.at) : "");
  const lines: string[] = []; let used = 0, left = nw.length;
  for (const r of nw) {
    const who = r.ticker ? [r.ticker, pctText(r.pct)].filter(Boolean).join(" ") : "";   // the name and its move, when the card has one
    const head = String(r.title || "").replace(/\s+/g, " ").trim();
    let line = nyHM(r.at) + " " + (who && !head.toUpperCase().startsWith(who.toUpperCase()) ? who + " · " : "") + head;
    if (line.length > 150) line = line.slice(0, 149).replace(/\s+\S*$/, "") + "…";
    const tail = left > 1 ? 40 : 0;   // room for the "+ N more" line
    const b = utf8(line) + 2;          // + the newline, which the JSON payload writes as two bytes
    if (used + b + tail > ROLL_BODY_BYTES) break;
    lines.push(line); used += b; left--;
  }
  if (left > 0) lines.push("+ " + left + " more · tap for the whole list");
  return { title, body: lines.join("\n") };
}
async function morningRollup(dry = false, note = "morning") {
  if (await rpc("push_quiet_now")) return { quiet: true, sent: 0 };
  if (!dry && note !== "morning") return { error: "note= is for dry runs only" };
  const since = new Date(Date.now() - 20 * 3600_000).toISOString();
  const rows: (Row & { at: string })[] = dry
    ? ((await pg("notify_stream?select=id,level,kind,ticker,title,body,source,url,pct,key,at,phone_box&phone_note=eq." + encodeURIComponent(note) +
        "&phone_sent=eq.0&at=gt." + encodeURIComponent(since) + "&order=id.asc&limit=2000")) || [])
    : ((await rpc("notify_claim_morning", { p_limit: 2000 })) || []);
  const subs: Sub[] = (await pg("push_subscriptions?select=endpoint,p256dh,auth,device,ua,box")) || [];
  if (!rows.length) return { held: 0, sent: 0, ...(dry ? { dry } : {}) };
  const byBox = new Map<string, (Row & { at: string })[]>();
  for (const r of rows) { const b = r.phone_box || "markets"; if (!byBox.has(b)) byBox.set(b, []); byBox.get(b)!.push(r); }
  const day = nyDay(), plan: unknown[] = [], errors: string[] = []; let sent = 0, failed = 0;
  for (const [box, rs] of byBox) {
    const { title, body } = rollupText(rs);
    const to = routeFor(subs, box).map((s) => ({ ...s, url: s.box ? BOX_HOME(s.box) : "https://station.scintillahub.ai/notify/" }));
    if (dry) { plan.push({ box, cards: rs.length, title, body, to: to.map((s) => (s.device || "?") + "/" + (s.box || "all")) }); continue; }
    const ids = rs.map((r) => r.id).join(",");
    if (!to.length) {   // no app on any device takes this box: say so on the rows instead of retrying all morning
      await pg("notify_stream?id=in.(" + ids + ")", { method: "PATCH", body: JSON.stringify({ phone_at: new Date().toISOString(), phone_sent: 0, phone_note: "morning: no app for box " + box }) });
      plan.push({ box, cards: rs.length, sent: 0, errors: ["no app for this box"] }); continue;
    }
    try {
      const res = await sendOne(to, false, { title, body, url: "https://station.scintillahub.ai/notify/", tag: "overnight-" + box + "-" + day, level: 2, bodyMax: 4000 });   // rollupText already kept the body under ROLL_BODY_BYTES
      sent += res.sent; failed += res.failed; errors.push(...res.errors);
      await pg("notify_stream?id=in.(" + ids + ")", { method: "PATCH", body: JSON.stringify(res.sent > 0
        ? { phone_at: new Date().toISOString(), phone_sent: res.sent, phone_note: "morning roll-up" }
        : { phone_note: "morning" }) });   // nothing reached a device: back in the queue for the next run
      plan.push({ box, cards: rs.length, sent: res.sent, errors: res.errors.slice(0, 2) });
    } catch (e) {
      errors.push(String(e).slice(0, 80));
      await pg("notify_stream?id=in.(" + ids + ")", { method: "PATCH", body: JSON.stringify({ phone_note: "morning" }) }).catch(() => {});
    }
  }
  if (dry) return { dry, note, held: rows.length, boxes: byBox.size, plan };
  return { held: rows.length, boxes: byBox.size, sent, failed, errors: errors.slice(0, 6), plan };
}

/* one message to every subscription, with the log row written whatever happens */
async function deliver(m: Msg, { dedupe = true } = {}) {
  if (!VAPID.publicKey || !VAPID.privateKey) return { error: "VAPID keys are not set in this function's secrets" };
  const quiet = await rpc("push_quiet_now");
  const can = await rpc("push_can_send_now");
  const declined = quiet ? "quiet window" : !can ? "rate limit" : null;
  if (!declined && dedupe) {
    const dup = await pg("push_log?select=id&key=eq." + encodeURIComponent(m.key) + "&declined=is.null&limit=1");
    if (Array.isArray(dup) && dup.length) return { key: m.key, declined: "already announced", sent: 0, failed: 0 };
  }
  let sent = 0, failed = 0, pruned = 0; const errors: string[] = [];
  if (!declined) {
    const all: Sub[] = (await pg("push_subscriptions?select=endpoint,p256dh,auth,device,ua,box")) || [];
    /* v13: a test may name one device (and one box) and reaches only that; anything else goes once per device, a box app taking it when the
       device has added the message's box ('markets' unless the message names one). A box app opens its own list when tapped. */
    const subs = m.device ? all.filter((s) => s.device === m.device && (!m.box || s.box === m.box)) : routeFor(all, m.box || "markets");
    const payloadFor = (s: Sub) => JSON.stringify({ title: m.title, body: m.body || "", url: s.box ? "/notify/b/" + s.box + "/" : (m.url || "/"), tag: m.key, at: m.at || new Date().toISOString() });
    for (const s of subs) {
      try {
        const r = await sendPush(s, payloadFor(s), VAPID, { ttl: 3600, urgency: "high", topic: m.kind.slice(0, 32) });
        const ep = "push_subscriptions?endpoint=eq." + encodeURIComponent(s.endpoint);
        if (r.status >= 200 && r.status < 300) { sent++; await pg(ep, { method: "PATCH", body: JSON.stringify({ last_ok_at: new Date().toISOString(), failures: 0, last_error: null }) }); }
        else if (r.status === 404 || r.status === 410) { pruned++; await pg(ep, { method: "DELETE" }); }
        else { failed++; errors.push((s.device || "?") + ": " + r.status + " " + r.text.slice(0, 80)); await pg(ep, { method: "PATCH", body: JSON.stringify({ last_error: r.status + " " + r.text.slice(0, 120), failures: 1 }) }); }
      } catch (e) { failed++; errors.push((s.device || "?") + ": " + String(e).slice(0, 80)); }
    }
  }
  await pg("push_log", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ kind: m.kind, key: m.key, title: m.title, body: m.body || null, url: m.url || null, sent, failed, declined }) });
  return { key: m.key, declined, sent, failed, pruned, errors };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("", { headers: CORS });
  const u = new URL(req.url), mode = u.searchParams.get("mode") || "";
  if (req.method === "GET" && mode === "vapid") return VAPID.publicKey ? J({ publicKey: VAPID.publicKey }) : J({ error: "VAPID keys are not set" }, 503);
  if (req.method !== "POST") return J({ error: "POST a message, or GET ?mode=vapid" }, 405);
  if (!(await authorized(req))) return J({ error: "unauthorized" }, 401);
  if (!SB || !SERVICE) return J({ error: "function environment incomplete" }, 500);
  try {
    if (mode === "stream") return J(await phoneFanOut(u.searchParams.get("dry") === "1"));
    if (mode === "morning") return J(await morningRollup(u.searchParams.get("dry") === "1", u.searchParams.get("note") || "morning"));
    if (mode === "lines") {
      /* v15: the phone text of one card, to check what a device got (read-only) */
      const id = Number(u.searchParams.get("id"));
      if (!Number.isInteger(id) || id <= 0) return J({ error: "?mode=lines needs &id=<card id>" }, 400);
      const rows: Row[] = (await pg("notify_stream?select=id,level,kind,ticker,title,body,source,url,pct,key&id=eq." + id)) || [];
      if (!rows.length) return J({ id, error: "no such card" }, 404);
      return J({ id, ...phoneLines(rows[0]) });
    }
    if (mode === "events") {
      /* 1 Nov: earnings prints and transcripts enter the switchboard, which carries them to every device */
      const pending = await rpc("push_events_pending");
      if (!Array.isArray(pending) || !pending.length) return J({ event: null, pending: 0 });
      const rows = (pending as Msg[]).map((m) => ({ level: m.kind === "actual" ? 3 : 2, kind: m.kind, ticker: (m.title.match(/^([A-Z.\-]{1,8}) reported/) || m.title.match(/for ([A-Z.\-]{1,8})$/) || [])[1] || null, title: m.title, body: m.body || null, source: "SCINTILLA", url: m.url || null, key: m.key, event_at: m.at || null }));
      const ins = await pg("notify_stream?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify(rows) });
      return J({ pending: pending.length, entered: Array.isArray(ins) ? ins.length : 0 });
    }
    if (mode === "test") {
      const body = await req.json().catch(() => ({}));
      const m: Msg = { kind: "test", key: "test|" + new Date().toISOString(), title: body.title || "SCINTILLA · test", body: body.body || "If you can read this, the route works.", url: body.url || "/preview/news/",
        device: body.device ? String(body.device) : undefined, box: body.box ? String(body.box) : undefined };
      return J(await deliver(m, { dedupe: false }));
    }
    const b = await req.json().catch(() => null);
    if (!b || !b.title) return J({ error: "body needs at least { title }" }, 400);
    const m: Msg = { kind: String(b.kind || "manual"), key: String(b.key || "manual|" + new Date().toISOString()), title: String(b.title).slice(0, 120), body: b.body ? String(b.body).slice(0, 240) : "", url: b.url ? String(b.url) : "/" };
    return J(await deliver(m));
  } catch (e) {
    const msg = String(e);
    const missing = /push_subscriptions|push_log|push_events_pending|push_can_send_now|push_quiet_now/.test(msg) && /404|42P01|PGRST202|PGRST205/.test(msg);
    return J({ error: msg.slice(0, 300), hint: missing ? "apply supabase/migrations/20261015_push_subscriptions.sql first" : undefined }, 500);
  }
});
