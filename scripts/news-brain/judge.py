# judge.py (20 Dec 2026, Scintilla coordinator; dispatch SCINTILLA-20261220-MKT21 D, the AI layer over every producer's cards).
# Alan (markets session, 16:54 ET): "I'm not sure if we can have like some AI model, like kind of like putting all of these rules on what
# qualifies. I like the rules, but also like wouldn't there should be some like some discretion on things that come in. And then like certain
# things even unconfirmed, I feel like it's okay to put, and we just mentioned it's not confirmed yet. I feel like we need to find out things fast."
#
# Runs in the local model's own Python (Library/Application Support/Scintilla/llm/venv, mlx_lm, Qwen2.5-7B-Instruct-4bit, no network once
# cached, no key, no bill). brain.py starts it every 15 minutes; it keeps the model loaded and reads each new card about 8 s after it lands,
# for JUDGE_SECONDS (default 870), then exits, so it never outlives the next start. One copy at a time (pid lock).
# A card the model judges CRITICAL is posted again as a CRITICAL copy: level 1 (the Macs stay quiet, they already spoke), critical = true
# (the phone sends it at once, day or night, to the CRITICAL app), "Not confirmed yet" when it rests on one unnamed source.
# Guards: at most JUDGE_MAX_PER_HOUR copies an hour, one copy per story (same words within 6 hours), cards older than 10 minutes are skipped,
# a card a producer already marked critical is left alone, and so is any event already sent as CRITICAL: same key or same words (6 h), or
# (a second, separate model question) the same incident retold (18 h). Each card waits 20 s first so a producer's own ring can land. Every verdict goes to brain/judge.jsonl; the log is ~/Library/Logs/scintilla-judge.log.
# Stop it: touch "~/Library/Application Support/Scintilla/brain/judge.off" (brain.py then starts no new one; the running one ends within 15 min).
#   python judge.py                 the live loop
#   python judge.py --replay 48     judge the last 48 hours of cards, print what it would have marked, post nothing
import datetime, json, os, re, subprocess, sys, time, urllib.request

HOME = os.path.expanduser("~"); SUP = HOME + "/Library/Application Support/Scintilla"; WORK = SUP + "/brain"; os.makedirs(WORK, exist_ok=True)
CFG = json.load(open(SUP + "/config.json")); URL = CFG["url"]; PG = {"apikey": CFG["anon"], "Authorization": "Bearer " + CFG["anon"]}
LOCK = os.environ.get("JUDGE_LOCK", WORK + "/judge.pid"); STATE = os.environ.get("JUDGE_STATE", WORK + "/judge-state.json")
VERDICTS = os.environ.get("JUDGE_VERDICTS", WORK + "/judge.jsonl"); DRY = os.environ.get("JUDGE_DRY") == "1"   # test: JUDGE_DRY=1 + other paths, posts nothing
RUN_FOR = int(os.environ.get("JUDGE_SECONDS", "870")); MAX_PER_HOUR = int(os.environ.get("JUDGE_MAX_PER_HOUR", "4")); HOLD = 20
SKIP_KINDS = {"ops", "system", "urth", "home", "lights", "blinds", "video", "read"}
# our own jobs' notes ("Report refresh had a problem", price watches, saved posts, digests) are never news; the Monitor's Situation cards are
SKIP_SOURCES = re.compile(r"^(ai judge|youtube|your push|stuck job|this mac|scintilla|research|report|saved post|texas power)\b", re.I)
RESEARCH_OK = re.compile(r"^(situation|x event watch)\b", re.I)
# a recap is never news: the events in it were judged when they landed (20 Dec: "SAUDI ARABIA S3 · overnight: Jeddah gas site strike unverified",
# 11 h after the strike, was marked again and the same-incident question missed it)
RECAP = re.compile(r"\b(overnight|recap|roundup|round-up|wrap|week in review|morning brief|evening brief|digest|summary)\s*:", re.I)

SYSTEM = (
    "You screen market headlines for a professional US stock trader. Mark a headline CRITICAL only when it reports a NEW, sudden event, already "
    "happening, that he must know within minutes, day or night, because it can move the whole stock market, oil, rates or the dollar sharply within hours. "
    "CRITICAL: a new strike or invasion by one state on another; any new attack on, or hit to, tankers, ships, oil or gas fields, refineries, pipelines, "
    "ports or power plants in the Gulf, Iraq, Saudi Arabia, the Strait of Hormuz or the Red Sea, by missile, drone, mine or boat, including a sinking, "
    "and even while a war is going on: each new attack counts; a new missile or drone salvo fired at ships; a major terror attack in a big city; a coup, or the death "
    "or assassination of a head of state; a nuclear incident; an emergency, unscheduled central-bank rate move; a halt or circuit breaker across a whole "
    "stock market; the failure or rescue of a major bank or exchange; sweeping tariffs, sanctions or export bans taking effect at once; a catastrophic "
    "disaster in a major economy. "
    "NOT CRITICAL: leaders weighing, considering, warning or threatening; arms deliveries and military readiness; missiles or drones intercepted or "
    "downed with no damage; counts, totals and tallies of earlier attacks; price moves and market reactions; analyst and bank forecasts; routine "
    "strikes in Gaza, Lebanon, Syria, the West Bank, Yemen, or between Ukraine and Russia (Ukraine's drones on Russian refineries included); routine "
    "central-bank liquidity operations (daily repos, injections, fixings); power-grid and data-center connection news; bills passed by one chamber; "
    "scheduled data, meetings and votes; earnings and company news; diplomacy, talks and statements; protests and domestic politics; court cases; opinion. "
    "When unsure, answer false. "
    'Reply with JSON only: {"critical": true or false, "confirmed": true or false, "why": "under 12 words"}. '
    "confirmed is false when the headline rests on one unnamed source, one side's claim, 'reports', 'sources say', 'unverified', or social media.")
# Never put a list of earlier events into this prompt: on 20 Dec a list of ONE unrelated card made the 7B model answer false to all 12 real attacks
# of 16-18 Dec (0/12; 7/12 without it). Repeats are caught by same_incident() below, a separate yes/no question.
# Worked examples, the model's calibration (20 Dec: the first version flagged 18 cards in 48 hours, about half of them threats, counts or routine strikes;
# v4 test on 25 known cards: 10 of 12 real attacks, 0 of 13 non-events).
EXAMPLES = [
    ("IRAN · IRGC Launches 130 Anti-Ship Missiles at Tankers in Strait of Hormuz", "Newswires", {"critical": True, "confirmed": True, "why": "mass missile attack on tankers in Hormuz"}),
    ("X · GULF WAR · TRUMP WEIGHS NEW IRAN STRIKES", "X digest", {"critical": False, "confirmed": False, "why": "weighing action, nothing happened yet"}),
    ("SAUDI · Drone launched by Yemen's Houthis struck a gas facility in the Saudi city of Jeddah", "Newswires", {"critical": True, "confirmed": True, "why": "hit on a Gulf gas facility"}),
    ("X · GULF WAR · 60,000 BOMBS TO ISRAEL", "X digest", {"critical": False, "confirmed": False, "why": "arms delivery, not an attack"}),
    ("ISRAEL · Three Hamas members killed in an Israeli airstrike targeting a security post in Khan Younis", "Newswires", {"critical": False, "confirmed": True, "why": "routine strike in a long-running local war"}),
    ("FED · Federal Reserve cuts rates by 50 basis points in emergency unscheduled meeting", "Reuters", {"critical": True, "confirmed": True, "why": "emergency central-bank move"}),
    ("GULF · Saudi-led coalition intercepts cruise missile launched toward Riyadh", "Newswires", {"critical": False, "confirmed": True, "why": "intercepted, no damage"}),
    ("CHIPS · US Senate Passes Chip Export Restrictions", "Newswires", {"critical": False, "confirmed": True, "why": "one chamber, not in force"}),
    ("IRAN · Explosions reported near Iran's Natanz nuclear site, sources say", "X digest", {"critical": True, "confirmed": False, "why": "possible strike on a nuclear site"}),
    ("RED SEA · Bulk carrier struck by Houthi missile near Hodeidah, crew evacuated", "Newswires", {"critical": True, "confirmed": True, "why": "new missile hit on a ship in the Red Sea"}),
    ("OIL · Oil jumps 4% after this week's tanker attacks", "Newswires", {"critical": False, "confirmed": True, "why": "market reaction, not a new event"}),
    ("OIL · At least nine tankers hit across the Gulf this week", "Newswires", {"critical": False, "confirmed": True, "why": "a tally of earlier attacks"}),
    ("IRAN · Iranian drone launches triple over the past week", "Newswires", {"critical": False, "confirmed": True, "why": "a count, not a new attack"}),
    ("CHINA · PBOC injects 180 billion yuan via 7-day reverse repos", "Newswires", {"critical": False, "confirmed": True, "why": "routine daily liquidity operation"}),
    ("OIL · Ukraine says its drones hit a Russian oil refinery in Volgograd", "Newswires", {"critical": False, "confirmed": False, "why": "routine strike in the Ukraine-Russia war"}),
]

def log(*a): print(datetime.datetime.now().strftime("%m-%d %H:%M:%S"), *a, flush=True)
def http(url, data=None, headers=None, timeout=20):
    return urllib.request.urlopen(urllib.request.Request(url, data=data, headers={**(headers or {}), "Content-Type": "application/json"}), timeout=timeout).read()
def rest(path): return json.loads(http(URL + "/rest/v1/" + path, headers=PG))
def parse_at(s):   # this Python is 3.9: fromisoformat wants exactly 3 or 6 digits after the seconds
    s = str(s).replace("Z", "+00:00"); m = re.match(r"(.*?\d\d:\d\d:\d\d)(\.\d+)?(.*)$", s)
    return datetime.datetime.fromisoformat(m.group(1) + ((m.group(2) or ".0") + "000000")[:7] + (m.group(3) or "+00:00"))
STOP = set("that this with from have will been were they their about after says said over into amid more than when what which while would could".split())
def words(t): return sorted(set(w for w in re.findall(r"[a-z]{4,}", str(t).lower()) if w not in STOP))
def same_story(a, b):   # two headlines about one event: at least 35% of their words shared
    a, b = set(a), set(b); return bool(a and b) and len(a & b) / len(a | b) >= 0.35

CLAIM = re.compile(r"\b(reportedly|reported|reports|claims?|claimed|sources? say|unverified|unconfirmed|alleged(ly)?|rumou?rs?)\b", re.I)
def judge_one(model, tok, generate, r):
    text = "Headline: " + str(r.get("title") or "") + "\nSource: " + str(r.get("source") or "?")
    if r.get("summary"): text += "\nSummary: " + re.sub(r"\s+", " ", str(r["summary"]))[:500]
    msg = [{"role": "system", "content": SYSTEM}]
    for t, src, ans in EXAMPLES: msg += [{"role": "user", "content": "Headline: " + t + "\nSource: " + src}, {"role": "assistant", "content": json.dumps(ans)}]
    msg.append({"role": "user", "content": text})
    raw = generate(model, tok, prompt=tok.apply_chat_template(msg, add_generation_prompt=True, tokenize=False), max_tokens=60).strip()
    m = re.search(r"\{.*?\}", raw, re.S)
    try: d = json.loads(m.group(0)) if m else {}
    except Exception: d = {}
    # the 7B model calls nearly everything confirmed (20 Dec: 0 of 10 caught attacks marked, "Iran army reports tanker fire" included), so the
    # headline's own words also decide: one side's report or claim, or an unverified one, is "Not confirmed yet"
    conf = d.get("confirmed") is not False and not CLAIM.search(str(r.get("title") or ""))
    return {"critical": d.get("critical") is True, "confirmed": conf, "why": str(d.get("why") or "")[:120], "raw": raw[:200]}

def wanted(r):
    kind = str(r.get("kind") or ""); src = str(r.get("source") or "").split(" · ")[0].strip()
    if r.get("critical") or kind in SKIP_KINDS or SKIP_SOURCES.search(src) or str(r.get("key") or "").startswith("critical-ai|"): return False
    if RECAP.search(str(r.get("title") or "")): return False
    return kind != "research" or bool(RESEARCH_OK.search(src))

SAME_SYS = ("You compare news headlines. Say whether the NEW headline reports the same incident as one of the EARLIER headlines: the same attack, at the "
    "same place, retold (another outlet's wording, a claim of responsibility, a confirmation or denial, an update, a damage or casualty count). A different attack, "
    "a new wave or salvo, another place, or another day is NOT the same incident. Reply with JSON only: {\"same\": true or false}.")
def same_incident(model, tok, generate, title, earlier):   # 20 Dec test: 4 of 4 right (2 retellings, 2 different attacks)
    if not earlier: return False
    msg = [{"role": "system", "content": SAME_SYS}, {"role": "user", "content": "EARLIER:\n" + "\n".join("- " + str(t)[:160] for t in earlier) + "\nNEW: " + str(title)[:200]}]
    raw = generate(model, tok, prompt=tok.apply_chat_template(msg, add_generation_prompt=True, tokenize=False), max_tokens=20)
    m = re.search(r"\{.*?\}", raw, re.S)
    try: return json.loads(m.group(0)).get("same") is True if m else False
    except Exception: return False

_SENT = {"at": 0, "titles": []}
def recent_critical():   # titles of CRITICAL cards from the last 18 hours, newest first (cached 60 s); "overnight:" recaps come ~11 h later
    if time.time() - _SENT["at"] > 60:
        since = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=18)).strftime("%Y-%m-%dT%H:%M:%SZ")
        try: _SENT["titles"] = [x.get("title") for x in rest("notify_stream?select=title&critical=is.true&at=gt." + since + "&order=id.desc&limit=8")]; _SENT["at"] = time.time()
        except Exception: pass
    return _SENT["titles"]

def already_critical(r, w):
    # the markets session's wire watcher posts its own rings with critical = true (20 Dec). Alan must not get the same event twice: a CRITICAL card
    # in the last 6 hours with this card's key, or about the same event (same_story), means the copy is not posted.
    since = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=6)).strftime("%Y-%m-%dT%H:%M:%SZ")
    try: crit = rest("notify_stream?select=id,title,key,source&critical=is.true&at=gt." + since + "&order=id.desc&limit=80")
    except Exception: return None   # cannot check: post (a double beats a miss)
    k = str(r.get("key") or "")
    for x in crit:
        xk = str(x.get("key") or "")
        if (k and (xk == k or xk == "critical-ai|" + k)) or same_story(w, words(x.get("title"))): return str(x.get("source") or "card " + str(x["id"]))[:40]
    return None

def post_copy(r, v):
    body = "Judged CRITICAL by the local model: " + (v["why"] or "a sudden market-moving event") + "." + (("\n\n" + str(r["summary"])) if r.get("summary") else "")
    args = {"p_token": CFG["token"], "p_title": str(r.get("title") or "")[:300], "p_body": body[:2000], "p_url": r.get("url"), "p_kind": r.get("kind") or "news",
            "p_level": 1, "p_key": "critical-ai|" + str(r.get("key") or r["id"])[:200], "p_ticker": r.get("ticker"),
            "p_source": ((r.get("source") or "") + " · AI judge").strip(" ·"), "p_critical": True, "p_unconfirmed": not v["confirmed"]}
    return http(URL + "/rest/v1/rpc/notify_post", data=json.dumps(args).encode(), headers=PG).decode()[:40]

def load_model():
    from mlx_lm import load, generate
    model, tok = load("mlx-community/Qwen2.5-7B-Instruct-4bit")
    return model, tok, generate

COLS = "id,at,level,kind,ticker,title,summary,source,url,key,critical"

def replay(hours, until=0):
    now = datetime.datetime.now(datetime.timezone.utc); f = "%Y-%m-%dT%H:%M:%SZ"
    rows = rest("notify_stream?select=" + COLS + "&at=gt." + (now - datetime.timedelta(hours=hours)).strftime(f) + "&at=lt." + (now - datetime.timedelta(hours=until)).strftime(f) + "&order=id.asc&limit=3000")
    rows = [r for r in rows if wanted(r)]
    model, tok, generate = load_model(); t0 = time.time(); hits = []; sent = []   # sent: [(time, words, title)] of copies the live judge would have posted
    for r in rows:
        v = judge_one(model, tok, generate, r)
        if v["critical"]:
            t = parse_at(r["at"]); w = words(r.get("title")); prior = [x for x in reversed(sent) if (t - x[0]).total_seconds() < 18 * 3600]
            dup = any(same_story(w, x[1]) for x in prior if (t - x[0]).total_seconds() < 6 * 3600) or same_incident(model, tok, generate, r.get("title"), [x[2] for x in prior][:8])
            if not dup: sent.append((t, w, r.get("title")))
            hits.append((r, v, dup))
    took = time.time() - t0
    print(json.dumps({"cards": len(rows), "flagged": len(hits), "would_post": sum(1 for h in hits if not h[2]), "seconds": round(took), "per_card_s": round(took / max(len(rows), 1), 2)}))
    for r, v, dup in hits:
        print(("  dup " if dup else "  ") + str(parse_at(r["at"]).astimezone().strftime("%m-%d %H:%M")) + " L" + str(r.get("level")) + " " + str(r.get("source"))[:16] + " | "
              + str(r.get("title"))[:110] + " | " + ("confirmed" if v["confirmed"] else "NOT CONFIRMED") + " | " + v["why"])

def live():
    try:
        old = int(open(LOCK).read().strip() or 0)
        if old and old != os.getpid() and "judge.py" in subprocess.run(["/bin/ps", "-p", str(old), "-o", "command="], capture_output=True, text=True, timeout=5).stdout:
            log("already running as", old); return   # one copy at a time
    except (OSError, ValueError, subprocess.SubprocessError): pass
    open(LOCK, "w").write(str(os.getpid()))
    try:
        st = json.load(open(STATE)) if os.path.exists(STATE) else {}
        last = int(st.get("last_id") or 0); posted = [t for t in st.get("posted", []) if time.time() - t < 3600]
        stories = [x for x in (st.get("stories") or []) if isinstance(x, list) and time.time() - x[0] < 6 * 3600]   # [[time, words], ...]
        if not last: last = int((rest("notify_stream?select=id&order=id.desc&limit=1") or [{"id": 0}])[0]["id"])
        t0 = time.time(); model, tok, generate = load_model(); log("judge up, from card", last, "| model loaded in", round(time.time() - t0, 1), "s")
        end = time.time() + RUN_FOR; n = 0
        while time.time() < end:
            try: rows = rest("notify_stream?select=" + COLS + "&id=gt." + str(last) + "&order=id.asc&limit=50")
            except Exception as e: log("read failed", str(e)[:120]); time.sleep(15); continue
            for r in rows:
                age = (datetime.datetime.now(datetime.timezone.utc) - parse_at(r["at"])).total_seconds()
                if wanted(r) and age < HOLD: break   # 20 s for a producer's own CRITICAL ring on the same event to land first (next round picks it up)
                last = max(last, int(r["id"]))
                if not wanted(r) or age > 600: continue
                t1 = time.time(); v = judge_one(model, tok, generate, r); n += 1
                rec = {"at": datetime.datetime.now().isoformat(timespec="seconds"), "id": r["id"], "s": round(time.time() - t1, 2), "late_s": round(age), "title": str(r.get("title"))[:160], **{k: v[k] for k in ("critical", "confirmed", "why")}}
                if v["critical"]:
                    w = words(r.get("title")); sent = already_critical(r, w)
                    if sent: rec["held"] = "already sent CRITICAL by " + sent
                    elif any(same_story(w, x[1]) for x in stories): rec["held"] = "same story within 6 h"
                    elif same_incident(model, tok, generate, r.get("title"), recent_critical()[:8]): rec["held"] = "same incident as a CRITICAL card in the last 18 h"
                    elif len(posted) >= MAX_PER_HOUR: rec["held"] = "hourly cap"
                    else:
                        try: rec["posted"] = "dry" if DRY else post_copy(r, v); posted.append(time.time()); stories.append([time.time(), w]); _SENT["at"] = 0; log("CRITICAL" + (" (dry)" if DRY else ""), r["id"], str(r.get("title"))[:90], "|", v["why"])
                        except Exception as e: rec["error"] = str(e)[:120]; log("post failed", r["id"], str(e)[:120])
                open(VERDICTS, "a").write(json.dumps(rec) + "\n")
            json.dump({"last_id": last, "posted": posted, "stories": stories}, open(STATE, "w"))
            time.sleep(8)
        log("judge done:", n, "cards read")
    finally:
        try:
            if open(LOCK).read().strip() == str(os.getpid()): os.remove(LOCK)
        except Exception: pass

if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--replay": replay(int(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 0)
    else: live()
