#!/usr/bin/python3
# brain.py (1 Nov 2026, coordinator). The news and YouTube brain's worker on the MacBook. launchd runs "tick" every 15 minutes (com.scintilla.brain).
# VIDEOS: new videos from the deep list -> the transcript from this Mac (gently, a few at a time) -> Kimi reads it by section -> stored, a card on every device, a note in the Obsidian vault.
# READS: pre-market, midday, close on trading days and a weekly on Sunday -> the real headlines and prices -> Kimi writes a short read -> stored, a card on every device, a note in the vault.
# Alan: "All I care about is that ... Kimmy is not blocked ... whoever takes the job does it fully, and cheaply". Nothing is lost when a worker is blocked: the job stays pending and the next tick
# tries again; after one Kimi failure in a tick the Codex worker on his ChatGPT login takes it. No paid API, no key in this file. Secrets: the Scintilla config (600) and the Keychain.
import datetime, json, os, re, subprocess, sys, tempfile, time, urllib.parse, urllib.request, warnings, zoneinfo
warnings.filterwarnings("ignore")
HOME = os.path.expanduser("~"); SUP = HOME + "/Library/Application Support/Scintilla"; WORK = SUP + "/brain"; os.makedirs(WORK, exist_ok=True)
CFG = json.load(open(SUP + "/config.json")); URL, ANON, TOKEN = CFG["url"], CFG["anon"], CFG["token"]
KIMI = "/Users/alanharvey/AlanOS/Operating System/system/tools/kimi-code/executor/launch_kimi.py"; CODEX = "/Users/alanharvey/AlanOS/Operating System/system/tools/codex-executor/run.py"
CODEX_DIR = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin"
def claude_bin():   # the desktop app keeps its command-line tool in a versioned folder; the newest one
    import glob
    c = glob.glob(HOME + "/Library/Application Support/Claude/claude-code/*/*/claude.app/Contents/MacOS/claude") + glob.glob(HOME + "/Library/Application Support/Claude/claude-code/*/claude.app/Contents/MacOS/claude")
    return max(c, key=os.path.getmtime) if c else "claude"
WORKERS = os.environ.get("BRAIN_WORKERS", "kimi,codex,claude").split(",")   # Alan: "if Kimmy is blocked, the job goes to ChatGPT. And if that fails too, it goes to you ... I don't want this to fail."
REPORT_URL = "https://volume-pulse-pied.vercel.app/story.html"
# Alan, 1 Nov: "No, I don't want the Newsbrain and Obsidian vault that I already have. It would be a completely separate thing ... Let's think about it first." Notes wait in a private folder until he decides.
VAULT = HOME + "/News Brain"; NOTIFY = HOME + "/.local/bin/scintilla-notify"; PAGE = "https://station.scintillahub.ai/notify/read.html"
NY = zoneinfo.ZoneInfo("America/New_York"); MAX_VIDEOS_PER_TICK = 3; MIN_VIDEO_MIN = 5
DESK = {"reuters.com","cnbc.com","wsj.com","barrons.com","marketwatch.com","benzinga.com","businessinsider.com","techcrunch.com","investors.com","nytimes.com","foxbusiness.com","ft.com","bloomberg.com","theguardian.com","news.sky.com","apnews.com","axios.com","theinformation.com","businesswire.com","globenewswire.com","prnewswire.com","newsfilecorp.com"}
LAWYERS = re.compile(r"(class action|lead plaintiff|securities (fraud|litigation|investigation|class)|shareholder (alert|investigation|rights|class)|investor (alert|deadline|notice)|investors? (have|has|face|should|are encouraged|who (lost|suffered|purchased|bought))|law (firm|offices)|\bLLP\b|encourages? .{0,80}(investors|shareholders)|on behalf of (investors|shareholders)|fraud investigation|deadline (alert|reminder))", re.I)

def log(*a): print(datetime.datetime.now().strftime("%m-%d %H:%M:%S"), *a, flush=True)
def iso(s):   # this Mac's /usr/bin/python3 is 3.9: it reads only 3 or 6 digits after the seconds, and the database drops trailing zeros ("29.57304"). From 9 to 22 Nov such a time stopped the video step 670 times.
    return datetime.datetime.fromisoformat(re.sub(r"\.(\d+)", lambda m: "." + (m.group(1) + "000000")[:6], str(s).replace("Z", "+00:00"), count=1))
def http(url, data=None, headers=None, timeout=25):
    r = urllib.request.Request(url, data=data, headers=headers or {}); return urllib.request.urlopen(r, timeout=timeout).read()
PG = {"apikey": ANON, "Authorization": "Bearer " + ANON, "Content-Type": "application/json"}
def rest(path): return json.loads(http(URL + "/rest/v1/" + path, headers=PG))
def rpc(fn, args): return json.loads(http(URL + "/rest/v1/rpc/" + fn, data=json.dumps(args).encode(), headers=PG) or b"null")
def put(what, row): return rpc("brain_put", {"p_token": TOKEN, "p_what": what, "p_row": row})
def notify(**k):
    args = [NOTIFY]
    for a, b in k.items():
        if b is not None and b != "": args += ["--" + a, str(b)]
    subprocess.run(args, capture_output=True, timeout=30)
def fmp_key():
    return subprocess.run(["/usr/bin/security", "find-generic-password", "-s", "FMP_API_KEY", "-w"], capture_output=True, text=True).stdout.strip()
def fmp(path, key): return json.loads(http("https://financialmodelingprep.com/stable/" + path + ("&" if "?" in path else "?") + "apikey=" + urllib.parse.quote(key), timeout=20))
def safe(s, n=80): return re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|#^\[\]]+', " ", str(s or ""))).strip()[:n].strip()
def links(tickers): return " ".join("[[" + re.sub(r"[^A-Za-z0-9.\-^]", "", t) + "]]" for t in tickers if t)

# ---- the worker: Kimi first; if he is blocked or fails, Codex on the ChatGPT login; nothing is lost either way ----
# ---- Kimi's meter. Alan: "what do you mean you can't see his meter? ... The codex bar ... showed it" and "we do need to consider the fucking 5-hour limits". CodexBar's own command tool reads it with no model call.
# At KIMI_STOP_AT of the 5-hour window the job goes straight to ChatGPT, so he is never run into the wall. No answer from the meter never stops a job. Each job's before and after lands in brain/kimi-meter.jsonl: what a read really costs. ----
CODEXBAR = "/Applications/CodexBar.app/Contents/Helpers/CodexBarCLI"; KIMI_STOP_AT = 80.0
def kimi_meter():
    try:
        r = subprocess.run([CODEXBAR, "usage", "--provider", "kimi", "--format", "json"], capture_output=True, text=True, timeout=45)
        u = json.loads(r.stdout)[0]["usage"]; w = u["secondary"]; m = (u.get("extraRateWindows") or [{}])[0].get("window") or {}
        return {"used": float(w["usedPercent"]), "resets": w.get("resetsAt"), "month": m.get("usedPercent"), "month_resets": m.get("resetsAt")}
    except Exception as e: log("no meter", str(e)[:120]); return None
def run_worker(job_id, folder, task, out_name, timeout=720):
    brief = folder + "/TASK.md"; open(brief, "w").write(task); out = folder + "/" + out_name; runs = WORK + "/runs"; os.makedirs(runs, exist_ok=True); safe_id = re.sub(r"[^A-Za-z0-9_-]", "-", job_id)[:60]
    for w in WORKERS:
        try:
            if w == "kimi":
                before = kimi_meter()
                if before and before["used"] >= KIMI_STOP_AT:
                    when = ""
                    try: when = " until " + iso(before["resets"]).astimezone(NY).strftime("%-I:%M %p")
                    except Exception: pass
                    notify(title="Kimi is at %d%% of his 5-hour limit: reads go to ChatGPT%s" % (before["used"], when), kind="ops", level=1, key="ops|kimi-limit|" + str(before["resets"]), source="News brain")
                    log("kimi at", before["used"], "so", job_id, "skips him"); continue
                jf = folder + "/kimi-job.json"; json.dump({"id": safe_id, "domain": "scintilla", "cwd": folder, "brief": brief, "result_root": runs, "timeout_seconds": timeout, "authorized": True, "source_issue": "alan-20261101-news-brain"}, open(jf, "w"))
                r = subprocess.run(["/usr/bin/python3", KIMI, "--job", jf], capture_output=True, text=True, timeout=timeout + 60)
                after = kimi_meter()
                try: open(WORK + "/kimi-meter.jsonl", "a").write(json.dumps({"at": datetime.datetime.now().isoformat(timespec="seconds"), "job": job_id, "before": before and before["used"], "after": after and after["used"], "month_before": before and before["month"], "month_after": after and after["month"]}) + "\n")
                except OSError: pass
            elif w == "codex":
                jf = folder + "/codex-job.json"; json.dump({"id": safe_id + "-codex", "owner": "scintilla", "authorized": True, "cwd": folder, "brief": brief, "result_root": runs, "model": "gpt-6-sol", "effort": "low", "sandbox": "workspace-write", "timeout_seconds": timeout}, open(jf, "w"))
                r = subprocess.run(["/usr/bin/python3", CODEX, jf], env={**os.environ, "PATH": CODEX_DIR + ":" + os.environ.get("PATH", "/usr/bin:/bin")}, capture_output=True, text=True, timeout=timeout + 60)
            elif w == "claude":
                env = {k: v for k, v in os.environ.items() if k not in ("ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CONFIG_DIR")}
                r = subprocess.run([claude_bin(), "-p", "Follow the instructions in TASK.md in this folder exactly. Read only files in this folder and write only the one output file it names.", "--model", "sonnet", "--allowedTools", "Read,Write", "--permission-mode", "acceptEdits"], cwd=folder, env=env, capture_output=True, text=True, timeout=timeout + 60, stdin=subprocess.DEVNULL)
            else: continue
            if _json_ok(out): return w
            log(w, "did not finish", job_id, (r.stdout + r.stderr)[-200:].replace("\n", " "))
        except Exception as e: log(w, "error", job_id, str(e)[:160])
    notify(title="A read could not run: every worker failed", body=job_id, kind="ops", level=1, key="ops|workers|" + datetime.datetime.now().strftime("%Y%m%d%H"), source="News brain")
    return None
def _json_ok(p):
    try: json.load(open(p)); return True
    except Exception: return False

# ---- the house report, read only. Alan: "you've seen the .com analysis that we've hosted ... the tone of that is important to track ... the tracking of things that support certain scenarios"; "Kimmy should be aware of the .com analysis too". The markets session owns it; we only read it. ----
SCOREBOARD_URL = "https://volume-pulse-pied.vercel.app/data/lab/story/scoreboard.json"   # the markets session's own record of each test, live since 1 Nov, refreshed at 6:50 AM and 4:35 PM on weekdays and 9:05 AM on Saturday. We only quote it, never decide a test.
# Alan, 22 Nov: the path once stored as "Expected" is called "Base case". The markets session first renamed it for readers only (the scoreboard kept the
# key "Expected" and his cards echoed it), then in the stored data too (volume-pulse 3cef720, 22 Nov evening): scoreboard.json now says "Base case" in its
# keys and its text, so this mapping changes nothing in today's file. It stays as a guard for any field or older copy that still says "Expected". Same rules
# as volume-pulse scripts/story/theme.py base_case(), copied (that folder is never edited from here); an id is never touched; lowercase "expected" stays.
_BC = [(r'\bEXPECTED PATH\b', 'BASE CASE'), (r'\bEXPECTED\b', 'BASE CASE'), (r'\b([Oo]ur|[Tt]he) Expected path\b', r'\1 Base case'),
       (r'\bExpected path\b', 'Base case'), (r'\b(on|On|than|of|under|inside) Expected\b', r'\1 the Base case'), (r'\bExpected\b', 'Base case')]
def base_case(s):
    if not isinstance(s, str) or ("Expected" not in s and "EXPECTED" not in s): return s
    for a, b in _BC: s = re.sub(a, b, s)
    return s
def base_case_all(x):
    if isinstance(x, str): return base_case(x)
    if isinstance(x, list): return [base_case_all(i) for i in x]
    if isinstance(x, dict): return {base_case(k): (v if k == "id" else base_case_all(v)) for k, v in x.items()}
    return x
def scoreboard():   # the whole file is 80 KB; the reads need each test's id, date, question, state and what would move the odds
    try:
        d = json.loads(http(SCOREBOARD_URL, timeout=15).decode("utf-8", "replace")); c = d.get("counts") or {}
        tests = [{"id": t.get("id"), "date": t.get("date"), "question": t.get("question"), "state": t.get("state"), "would_move": t.get("threshold_wording")} for t in d.get("tests") or []]
        return "\n\n## SCOREBOARD (the markets session's own record; quote it, never change it)\n" + json.dumps(base_case_all({"as_of": d.get("as_of"), "tests_fired": c.get("fired"), "tests_in_all": c.get("tests"), "published_odds": (d.get("published_odds") or {}).get("odds"), "implied_odds": (d.get("implied_odds") or {}).get("odds"), "odds_differ": d.get("odds_differ_in_words"), "judgment": d.get("judgment"), "fired_events": d.get("events"), "tests": tests}), ensure_ascii=False)[:14000]
    except Exception as e: log("no scoreboard", str(e)[:120]); return ""
def report_context(limit=9000):
    try: return _report_context(limit) + scoreboard()
    except Exception as e: log("no report context", str(e)[:120]); return ""
def _report_context(limit=9000):
    try:
        h = http(REPORT_URL, timeout=20).decode("utf-8", "replace"); parts = re.split(r"(?=<h2[ >])", h); keep = []
        for part in parts:
            m = re.match(r"<h2[^>]*>(.*?)</h2>", part, re.S); name = re.sub(r"<[^>]+>", " ", m.group(1)).strip() if m else ""
            if re.search(r"whole story|four paths|how we will know", name, re.I): keep.append("## " + name + "\n" + strip_html(part)[:limit // 2])
        if not keep: log("report headings not found, reading the whole page"); return strip_html(h)[:limit]   # the report gets rewritten; never lose its context over a renamed heading
        return "\n\n".join(keep)[:limit]
    except Exception as e: log("no report context", str(e)[:120]); return ""

# ---- videos ----
def chapters_of(desc):
    out = []
    for line in (desc or "").splitlines():
        m = re.match(r"^\s*\(?(\d{1,2}:\d{2}(?::\d{2})?)\)?\s*[-–—:|]?\s*(.+)$", line)
        if m: out.append({"at": m.group(1), "title": m.group(2).strip()[:120]})
    return out if len(out) >= 2 else []
def description(video_id):
    h = http("https://www.youtube.com/watch?v=" + video_id, headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"}).decode("utf-8", "replace")
    m = re.search(r'"shortDescription":"((?:[^"\\]|\\.)*)"', h)
    return json.loads('"' + m.group(1) + '"') if m else ""
def secs(at):
    p = [int(x) for x in str(at).split(":") if x.isdigit()]; n = 0
    for x in p: n = n * 60 + x
    return n
VIDEO_TASK = """You are reading one YouTube video for a professional trader. Do not browse the web, do not run anything except reading these files and writing the one output file.

Files in this folder: transcript.txt (auto captions with [mm:ss] times; words may be misheard), description.txt (the video's description; it may list chapters), report.txt (our own research report on the AI trade, for context only).
Video: "{title}" by {channel}, {duration}.{note}

Write read.json, valid JSON, with exactly these keys:
- "takeaway": one sentence, under 25 words: what this person is actually saying the market or the stock will do and why.
- "sections": a list, one per topic in the order spoken. {chapters} At most 10. Each item: {{"at":"mm:ss","title":"short title","points":["2 or 3 short plain sentences with the specifics: tickers, price levels, dates, numbers"]}}.
- "tickers": every stock, ETF or index discussed with a real view, each {{"t":"MU","view":"bullish|bearish|neutral","why":"under 15 words","levels":"price levels named, or empty"}}.
- "calls": the specific calls with a level or a date, each one short sentence.
- "vs_report": one sentence on the paths in report.txt. Its "four paths" chapter lists dated tests with thresholds, and only those count as support: the SCOREBOARD section says which have fired, and you never decide one yourself. If this video speaks to one that has fired, name its id and the path it moves. Otherwise begin "No test fired." and say in a few words which way the video leans, as an opinion, naming the path as the report names it. Empty if it has nothing to do with them.
Fix obviously misheard names (for example "micron" is MU, "nvidia" is NVDA). Say what they said; do not add your own opinion, no disclaimers, no adjectives like "notable". If something is unclear, leave it out.
When read.json is written and parses as JSON, stop.
"""
def videos(limit=MAX_VIDEOS_PER_TICK, hours=48):
    deep = rpc("brain_deep", {"p_token": TOKEN}) or {}; ids = list((deep.get("ids") or {}).keys())
    if not ids: return
    since = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = rest("youtube_feed?select=video_id,title,channel,channel_id,duration,published_at,is_short,live_state&channel_id=in.(" + ",".join(ids) + ")&published_at=gte." + since + "&order=published_at.desc&limit=60")
    def mins(d):
        m = re.match(r"(\d+):", str(d or "")); return int(m.group(1)) if m else 0
    rows = [r for r in rows if not r.get("is_short") and r.get("live_state") not in ("live", "upcoming") and mins(r.get("duration")) >= MIN_VIDEO_MIN]
    if not rows: return
    done = {x["video_id"] for x in rest("youtube_reads?select=video_id&tier=eq.deep&video_id=in.(" + ",".join(r["video_id"] for r in rows) + ")")}
    state = {x["video_id"]: x for x in rpc("brain_transcript_state", {"p_token": TOKEN, "p_ids": [r["video_id"] for r in rows]})}
    n = 0
    for r in rows:
        v = r["video_id"]
        if v in done or n >= limit: continue
        st = state.get(v)
        if st and st["status"] == "none":
            age = datetime.datetime.now(datetime.timezone.utc) - iso(st["fetched_at"])
            if age < datetime.timedelta(minutes=55): continue
        n += 1
        channel = (deep["ids"].get(r["channel_id"]) or r.get("channel") or "").strip()
        if read_one(r, channel) == "blocked": break
        time.sleep(4)
def read_one(r, channel, note=None):
    from youtube_transcript_api import YouTubeTranscriptApi
    v = r["video_id"]; folder = tempfile.mkdtemp(prefix=v + "-", dir=WORK)
    try:
        tr = YouTubeTranscriptApi().fetch(v, languages=["en", "en-US", "en-GB"])
        lines = [f"[{int(s.start)//60:02d}:{int(s.start)%60:02d}] {s.text}" for s in tr]; text = "\n".join(lines)
        put("transcript", {"video_id": v, "status": "ok", "lang": getattr(tr, "language_code", "en"), "generated": getattr(tr, "is_generated", True), "segments": len(lines), "chars": len(text), "text": text})
    except Exception as e:
        log("no transcript yet", v, type(e).__name__); put("transcript", {"video_id": v, "status": "none", "error": type(e).__name__ + ": " + str(e)[:200]}); time.sleep(4); return "none"
    desc = ""
    try: desc = description(v)
    except Exception as e: log("no description", v, str(e)[:120])
    open(folder + "/transcript.txt", "w").write(text); open(folder + "/description.txt", "w").write(desc); open(folder + "/report.txt", "w").write(report_context(5000))
    ch = chapters_of(desc)
    task = VIDEO_TASK.format(title=r["title"], channel=channel, duration=r.get("duration") or "", note="\nHe sent this video himself with this note, so answer it in the takeaway or the first section: " + note if note else "", chapters="Use exactly the description's chapters as the sections." if ch else "The description has no chapters: cut by topic yourself.")
    worker = run_worker("yt-" + v, folder, task, "read.json")
    if not worker: log("left pending", v); return "blocked"
    d = json.load(open(folder + "/read.json"))
    put("read", {"video_id": v, "channel": channel, "channel_id": r.get("channel_id"), "title": r["title"], "published_at": r.get("published_at"), "duration": r.get("duration"), "tier": "deep", "takeaway": d.get("takeaway"), "sections": d.get("sections"), "tickers": d.get("tickers"), "calls": d.get("calls"), "chapters": ch, "worker": worker, "vs_report": d.get("vs_report") or None, "note": note})
    notify(title=d.get("takeaway") or r["title"], url=PAGE + "?v=" + v, kind="video", level=2, key="video|" + v, ticker=channel, source="YouTube · " + str(r.get("duration") or ""))
    note_video(r, channel, d, ch); log("read", channel, v, worker)
    return "ok"
def note_video(r, channel, d, ch):
    day = str(r.get("published_at") or "")[:10]; folder = VAULT + "/YouTube/" + safe(channel); os.makedirs(folder, exist_ok=True); tick = [t.get("t") for t in d.get("tickers") or []]
    out = ["---", "type: video", "channel: " + json.dumps(channel), "date: " + day, "video: https://youtu.be/" + r["video_id"], "tickers: " + json.dumps(tick), "---", "", "# " + r["title"], "", "**" + (d.get("takeaway") or "") + "**", "", links(tick), ""]
    for s in d.get("sections") or []:
        out += ["## [" + str(s.get("at")) + "](https://youtu.be/" + r["video_id"] + "?t=" + str(secs(s.get("at"))) + ") " + str(s.get("title")), ""] + ["- " + str(p) for p in s.get("points") or []] + [""]
    if d.get("tickers"): out += ["## Names", ""] + ["- [[" + str(t.get("t")) + "]] " + str(t.get("view")) + ": " + str(t.get("why")) + (" (" + t["levels"] + ")" if t.get("levels") else "") for t in d["tickers"]] + [""]
    if d.get("calls"): out += ["## Calls", ""] + ["- " + str(c) for c in d["calls"]] + [""]
    open(folder + "/" + day + " " + safe(r["title"]) + ".md", "w").write("\n".join(out))

# ---- the reads ----
READ_TASK = """You write the {label} read for a professional trader who has no time. Do not browse the web and do not run anything except reading these files and writing the one output file.

Files here: prices.txt (index, sectors, macro and his names with today's % move), headlines.txt (real headlines, newest first, each with time, name, source), his_names.txt (the names he follows), report.txt (our own research report on the AI trade: its story, its four paths and the signs it tracks).

Write read.json, valid JSON, with exactly these keys:
- "title": at most 8 words, what this {label} is about.
- "takeaway": one sentence, at most 25 words: the single thing that matters most.
- "points": 4 to 6 short lines, each at most 25 words, the most important first: what moved, why, with the real numbers from prices.txt. Name the tickers. One line must say where money went, not only what fell: the sectors and areas that were up, from prices.txt (do not claim fund flows you cannot see).
- "scenario": one or two sentences in the tone of report.txt. Its "four paths" chapter lists dated tests with thresholds, and only those count as support for a path. report.txt's SCOREBOARD section is the record: a test has fired only when its state says so, and you never decide one yourself. If one has fired, name its id (T01 to T20) and the path it moves. If none has, begin "No test fired." and say in a few words which way the news leans, as an opinion, naming the path as the report names it; you may name the next test due by id and date. If odds_differ says the odds differ, say so. Thresholds and points are judgment: never call them measured. Empty if nothing relevant moved.
- "names": up to 8 of his names that actually had news or a big move: {{"t":"MU","pct":-3.4,"why":"under 15 words"}}. Use the % from prices.txt.
- "watch": up to 3 short lines: what is next (a report, a release, a level), only if the headlines or the files say so.
Write like a desk note: plain, direct, no hype, no disclaimers, no advice wording, no adjectives like "notable". Do not invent numbers or events that are not in the files. If little happened, say so in fewer points.
When read.json is written and parses as JSON, stop.
"""
LABELS = {"premarket": "pre-market", "midday": "midday", "close": "market close", "weekly": "weekly", "test": "market"}
def make_read(kind, hours, stamp=None):
    now = datetime.datetime.now(NY); key = kind + "|" + (stamp or now.strftime("%Y-%m-%d"))
    if kind != "test" and rest("news_reads?select=id&read_key=eq." + urllib.parse.quote(key)): return
    k = fmp_key(); since = time.time() - hours * 3600
    mine = [r["ticker"] for r in rest("station_lists?select=ticker,list&list=in.(mine,radar)&order=position.asc")]; mine = list(dict.fromkeys(mine))
    macro = ["SPY", "QQQ", "DIA", "IWM", "RSP", "SMH", "XLK", "XLC", "XLY", "XLF", "XLI", "XLE", "XLV", "XLP", "XLU", "XLB", "XLRE", "VTV", "VUG", "TLT", "HYG", "GLD", "SLV", "^VIX", "ESUSD", "NQUSD", "CLUSD", "GCUSD", "BTCUSD", "DX-Y.NYB"]
    quotes = fmp("batch-quote?symbols=" + urllib.parse.quote(",".join(dict.fromkeys(macro + mine))), k); qmap = {q["symbol"]: q for q in quotes}
    p = ["MARKET"] + [f"{s}: {qmap[s]['price']} ({qmap[s].get('changePercentage', 0):+.2f}%)" for s in macro if s in qmap] + ["", "HIS NAMES"] + [f"{s}: {qmap[s]['price']} ({qmap[s].get('changePercentage', 0):+.2f}%)" for s in mine if s in qmap]
    rows = rest("news?select=ticker,title,site,published_ts&feed=eq.fmp&published_ts=gte." + str(int(since)) + "&order=published_ts.desc&limit=800")
    try:
        for a in fmp("news/general-latest?page=0&limit=80", k):
            d = datetime.datetime.strptime(a["publishedDate"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=NY).timestamp() if a.get("publishedDate") else 0
            if d >= since: rows.append({"ticker": "MARKET", "title": a.get("title"), "site": a.get("site"), "published_ts": int(d)})
    except Exception as e: log("no market news", str(e)[:120])
    seen, keep = set(), []
    for r in sorted(rows, key=lambda x: -(x.get("published_ts") or 0)):
        site = str(r.get("site") or "").lower().replace("www.", ""); t = str(r.get("title") or ""); nt = re.sub(r"[^a-z0-9]+", " ", t.lower()).strip()
        if site not in DESK or LAWYERS.search(t) or nt in seen: continue
        seen.add(nt); keep.append(r)
    head = [datetime.datetime.fromtimestamp(r["published_ts"], NY).strftime("%a %H:%M") + " | " + str(r.get("ticker")) + " | " + str(r.get("site")) + " | " + str(r.get("title")) for r in keep[:220]]
    folder = tempfile.mkdtemp(prefix="read-" + kind + "-", dir=WORK)
    open(folder + "/prices.txt", "w").write("\n".join(p)); open(folder + "/headlines.txt", "w").write("\n".join(head)); open(folder + "/his_names.txt", "w").write(" ".join(mine)); open(folder + "/report.txt", "w").write(report_context())
    worker = run_worker("read-" + kind + "-" + now.strftime("%H%M"), folder, READ_TASK.format(label=LABELS[kind]), "read.json", timeout=420)
    if not worker: log("read left pending", kind); return
    d = json.load(open(folder + "/read.json"))
    rid = put("news_read", {"kind": kind, "read_key": key, "title": d.get("title"), "takeaway": d.get("takeaway"), "points": d.get("points"), "names": d.get("names"), "watch": d.get("watch"), "sources": len(head), "worker": worker, "scenario": d.get("scenario") or None})
    notify(title=d.get("takeaway") or d.get("title"), url=PAGE + "?r=" + str(rid), kind="read", level=2, key="read|" + key, ticker="AI READ", source=LABELS[kind].capitalize())
    folder2 = VAULT + "/Reads"; os.makedirs(folder2, exist_ok=True); names = [n.get("t") for n in d.get("names") or []]
    out = ["---", "type: read", "kind: " + kind, "date: " + now.strftime("%Y-%m-%d"), "tickers: " + json.dumps(names), "---", "", "# " + str(d.get("title")), "", "**" + str(d.get("takeaway")) + "**", ""] + ["- " + str(x) for x in d.get("points") or []] + ["", "## Names", ""] + ["- [[" + str(n.get("t")) + "]] " + str(n.get("pct")) + "%: " + str(n.get("why")) for n in d.get("names") or []] + ["", "## Next", ""] + ["- " + str(x) for x in d.get("watch") or []] + [""]
    open(folder2 + "/" + now.strftime("%Y-%m-%d") + " " + kind + ".md", "w").write("\n".join(out))
    log("read", kind, rid, worker, len(head), "headlines")
def market_closed(day):   # a holiday has no tape of its own: on Christmas Day 2026 three reads told the day before as today's. Calendar unreadable = an ordinary day
    try: return any(r["is_trading_day"] is False for r in rest("market_calendar?select=is_trading_day&d=eq." + day))
    except Exception as e: log("calendar unreadable", str(e)[:80]); return False
def reads_due():
    now = datetime.datetime.now(NY); hm = now.hour * 60 + now.minute; wd = now.weekday()
    if wd < 5 and 8 * 60 + 45 <= hm < 20 * 60 and not market_closed(now.strftime("%Y-%m-%d")):
        if 8 * 60 + 45 <= hm < 11 * 60: make_read("premarket", 17)
        if 12 * 60 + 30 <= hm < 15 * 60: make_read("midday", 5)
        if 16 * 60 + 20 <= hm < 20 * 60: make_read("close", 8)
    if wd == 6 and hm >= 18 * 60: make_read("weekly", 7 * 24)

# ---- what he pushes: a star on a card, a list row or a read; any link ----
ARTICLE_TASK = """A professional trader pushed this story into his notes. Do not browse the web and do not run anything except reading page.txt and writing the one output file.
Link: {url}
Headline, if known: {title}
His note, if any: {note}

Write read.json, valid JSON, with exactly these keys: "title" (the story's headline), "takeaway" (one sentence, under 25 words), "points" (2 to 5 short lines with the specifics: numbers, names, dates), "tickers" (the stock symbols it is really about).
If page.txt is a login wall or has no real story, use only what the headline says and keep points short. No opinion, no disclaimers.
When read.json is written and parses as JSON, stop.
"""
def strip_html(h):
    h = re.sub(r"(?is)<(script|style|noscript|svg|nav|footer|header)[^>]*>.*?</\\1>", " ", h); h = re.sub(r"(?s)<[^>]+>", " ", h)
    return re.sub(r"[ \t\r\f\v]+", " ", re.sub(r"\n\s*\n+", "\n", h)).strip()
def kept():
    for k in rpc("brain_kept_pending", {"p_token": TOKEN}) or []:
        u = k["url"]; m = re.search(r"(?:youtu\.be/|youtube\.com/(?:watch\?(?:.*&)?v=|live/|shorts/))([A-Za-z0-9_-]{11})", u)
        try:
            if m:
                v = m.group(1); rows = rest("youtube_feed?select=video_id,title,channel,channel_id,duration,published_at&video_id=eq." + v); r = rows[0] if rows else None
                if not r:
                    o = json.loads(http("https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote("https://youtu.be/" + v))); r = {"video_id": v, "title": o.get("title"), "channel": o.get("author_name"), "channel_id": None, "duration": None, "published_at": None}
                res = read_one(r, (r.get("channel") or "").strip(), k.get("note"))
                if res == "blocked": return
                rpc("brain_kept_done", {"p_token": TOKEN, "p_id": k["id"], "p_state": "done" if res == "ok" else "failed", "p_result": res}); continue
            folder = tempfile.mkdtemp(prefix="kept-", dir=WORK); page = ""
            try: page = strip_html(http(u, headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"}).decode("utf-8", "replace"))[:40000]
            except Exception as e: log("page not read", u[:80], str(e)[:80])
            open(folder + "/page.txt", "w").write(page)
            worker = run_worker("kept-" + str(k["id"]), folder, ARTICLE_TASK.format(url=u, title=k.get("title") or "", note=k.get("note") or ""), "read.json", timeout=300)
            if not worker: return
            d = json.load(open(folder + "/read.json")); day = datetime.datetime.now(NY).strftime("%Y-%m-%d"); f2 = VAULT + "/Pushed"; os.makedirs(f2, exist_ok=True); tick_ = d.get("tickers") or []
            out = ["---", "type: pushed", "date: " + day, "url: " + u, "tickers: " + json.dumps(tick_), "---", "", "# " + str(d.get("title") or k.get("title") or u), "", "**" + str(d.get("takeaway") or "") + "**", "", links(tick_), ""] + ["- " + str(x) for x in d.get("points") or []] + ["", u, ""]
            if k.get("note"): out += ["His note: " + str(k["note"]), ""]
            open(f2 + "/" + day + " " + safe(d.get("title") or u) + ".md", "w").write("\n".join(out))
            rpc("brain_kept_done", {"p_token": TOKEN, "p_id": k["id"], "p_state": "done", "p_result": d.get("takeaway") or ""}); log("kept", u[:80], worker)
            notify(title=d.get("takeaway") or d.get("title") or k.get("title") or u, url=u, kind="read", level=2, key="kept|" + str(k["id"]), source="Your push", ticker=(tick_[0] if tick_ else None))   # what he sent comes back as a card, like everything else
        except Exception as e:
            log("kept failed", u[:80], str(e)[:160]); rpc("brain_kept_done", {"p_token": TOKEN, "p_id": k["id"], "p_state": "failed", "p_result": str(e)[:200]})

# ---- the light reads: one line from the free local model on what a chapter list says. Alan: "it seemed like ... just a raw extraction of the chapters"; "put in open source models into these processes" ----
def light_lines(limit=12):
    # 1 Nov. Alan: "Qwen, one sentence seems a little bit, I don't know". Two or three sentences now, from the title, the chapters and the description, so a video with no chapters gets a read too.
    llm = SUP + "/llm/venv/bin/python"
    if not os.path.exists(llm): return
    rows = rest("youtube_reads?select=video_id,title,chapters,description&tier=eq.light&takeaway=is.null&worker=eq.none&order=published_at.desc&limit=120")
    job = []
    for r in rows:
        ch = [c.get("title", "") for c in (r.get("chapters") or [])][:16]; desc = str(r.get("description") or "")
        if ch or len(desc) >= 80: job.append({"id": r["video_id"], "title": r["title"], "chapters": ch, "description": desc[:1200]})
        if len(job) >= limit: break
    if not job: return
    try:
        p = subprocess.run([llm, SUP + "/lines.py"], input=json.dumps(job), capture_output=True, text=True, timeout=420)
        got = json.loads(p.stdout.strip().splitlines()[-1])
    except Exception as e: log("lines failed", str(e)[:160]); return
    for j in job:
        line = re.sub(r"^((the|this) (video|episode|podcast) \w+( that)?|the main (argument|point|news)( here)? is( that)?)\s+", "", str(got.get(j["id"]) or "").strip().strip('"'), flags=re.I); line = line[:1].upper() + line[1:]; src = j["title"] + " " + " ".join(j["chapters"]) + " " + j["description"]
        bad = not line or len(line.split()) > 80 or any(t not in src for t in re.findall(r"\b[A-Z]{2,5}\b", line) if t not in ("AI", "US", "CEO", "IPO", "ETF", "GDP", "CPI", "FED", "EPS"))   # the model once invented a ticker; a read that names one the video does not is dropped
        put("line", {"video_id": j["id"], "takeaway": None if bad else line, "worker": "qwen"})
    log("lines", len(job))

def backup_check():   # once a day: is the last worker in the chain still signed in? Its sign-in expires, and only Alan can renew it, so say so before it is needed
    mark = WORK + "/backup-check-" + datetime.datetime.now(NY).strftime("%Y%m%d")
    if os.path.exists(mark): return
    open(mark, "w").write("1")
    env = {k: v for k, v in os.environ.items() if k not in ("ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CONFIG_DIR")}
    r = subprocess.run([claude_bin(), "auth", "status", "--json"], env=env, capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL)
    # the log only, no card. 2 Nov: "I got something about a Gmail worker signed out on the iMac ... It said to click to sign in. I clicked it, it left, and nothing happened." That card had no link and named a file on the MacBook's Desktop. Kimi and ChatGPT carry the reads; if all three fail, run_worker posts its own card.
    if not json.loads(r.stdout or "{}").get("loggedIn"): log("the Claude backup worker is signed out; SIGN_IN_GMAIL_WORKER on the MacBook's Desktop")

# ---- the vault's map. Alan: "a vault with my pushes and full reads. I like it. But we should have a way of visualizing tickers and classifications of things."
# One note per name, one per class (the Hub's cohorts), each listing what the reads said, newest first. Obsidian's graph is the tree; the same data draws as bars at station.scintillahub.ai/notify/map.html on every device. Written fresh on each pass from the database; the notes under YouTube, Reads and Pushed stay as they were written. ----
PLAIN_NAMES = {"SILVER": "METALS", "GOLD": "METALS", "OIL": "MACRO", "WTI": "MACRO", "BRENT": "MACRO", "SPX": "INDEXES", "S&P 500": "INDEXES", "NASDAQ": "INDEXES", "NDX": "INDEXES", "SOX": "INDEXES", "DOW": "INDEXES", "RUT": "INDEXES", "VIX": "INDEXES", "BITCOIN": "CRYPTO", "BTC": "CRYPTO", "ETH": "CRYPTO", "DXY": "MACRO", "TLT": "MACRO", "10Y": "MACRO", "OPENAI": "AI SOFTWARE", "ANTHROPIC": "AI SOFTWARE"}
def bar(n, unit="▰"): return unit * min(n, 12)
def vault_index():
    reads = rest("youtube_reads?select=video_id,channel,title,published_at,takeaway,tickers,vs_report,note&tier=eq.deep&order=published_at.desc&limit=500")
    cohort = {r["ticker"].upper(): r["cohort"] for r in rest("cohorts?select=ticker,cohort&limit=2000")}
    company = {r["ticker"].upper(): r["name"] for r in rest("company_profile?select=ticker,name&limit=2000")}
    by = {}
    for r in reads:
        day = str(r.get("published_at") or "")[:10]; ch = str(r.get("channel") or "").strip(); link = "YouTube/" + safe(ch) + "/" + day + " " + safe(r.get("title"))
        for t in r.get("tickers") or []:
            name = re.sub(r"[^A-Za-z0-9.\-^& ]", "", str(t.get("t") or "")).strip().upper()   # "Gold" and "GOLD" are one name, and one file
            if name: by.setdefault(name, []).append({"day": day, "who": ch, "link": link, "view": str(t.get("view") or "neutral"), "why": t.get("why") or "", "levels": t.get("levels") or ""})
    for sub in ("Tickers", "Classes"): os.makedirs(VAULT + "/" + sub, exist_ok=True)
    classes = {}
    for name, items in by.items():
        c = (cohort.get(name) or PLAIN_NAMES.get(name) or "OTHER").replace(" ", "_"); classes.setdefault(c, []).append((name, items))
        up = sum(1 for i in items if i["view"] == "bullish"); dn = sum(1 for i in items if i["view"] == "bearish"); title = name + (" · " + company[name.upper()] if name.upper() in company else "")
        out = ["---", "type: name", "class: " + c, "bullish: " + str(up), "bearish: " + str(dn), "---", "", "# " + title, "", "Class: [[" + c.replace("_", " ") + "]]", "", "Bullish " + bar(up) + " " + str(up) + "   ·   Bearish " + bar(dn) + " " + str(dn), "", "## What the reads said", ""]
        out += ["- " + i["day"] + " [[" + i["link"] + "|" + i["who"] + "]] **" + i["view"] + "**: " + str(i["why"]) + (" (" + i["levels"] + ")" if i["levels"] else "") for i in items]
        open(VAULT + "/Tickers/" + safe(name) + ".md", "w").write("\n".join(out) + "\n")
    for c, rows in classes.items():
        rows.sort(key=lambda x: -len(x[1])); out = ["---", "type: class", "---", "", "# " + c.replace("_", " "), ""]
        for name, items in rows:
            up = sum(1 for i in items if i["view"] == "bullish"); dn = sum(1 for i in items if i["view"] == "bearish")
            out.append("- [[" + safe(name) + "]] bullish " + bar(up) + " " + str(up) + " · bearish " + bar(dn) + " " + str(dn))
        open(VAULT + "/Classes/" + c.replace("_", " ") + ".md", "w").write("\n".join(out) + "\n")
    week = (datetime.datetime.now(NY) - datetime.timedelta(days=7)).strftime("%Y-%m-%d"); top = sorted(((sum(1 for i in v if i["day"] >= week), k) for k, v in by.items()), reverse=True)[:12]
    home = ["# News Brain", "", "Your pushes and the full reads, nothing else. Written by the news brain.", "", "**The picture of it:** [the map, by class and by name](https://station.scintillahub.ai/notify/map.html). In Obsidian, the Graph view (the dots icon on the left) is the same tree.", "", "- **YouTube**: section-by-section reads of the channels you chose, and any video you pushed", "- **Pushed**: stories and videos you sent, with your notes", "- **Reads**: the pre-market, midday, close and weekly reads", "- **Tickers**: one page per name: what every read said about it", "- **Classes**: the same names by class", "", "## Most talked about, last 7 days", ""]
    home += ["- [[" + safe(k) + "]] " + bar(n) + " " + str(n) for n, k in top if n] + [""]
    open(VAULT + "/News Brain.md", "w").write("\n".join(home))
    cfg = VAULT + "/.obsidian"; os.makedirs(cfg, exist_ok=True)
    if not os.path.exists(cfg + "/graph.json"):
        rgb = lambda h: {"a": 1, "rgb": int(h, 16)}
        json.dump({"collapse-filter": True, "search": "", "showTags": False, "showAttachments": False, "hideUnresolved": True, "showOrphans": False, "collapse-color-groups": False, "colorGroups": [{"query": "path:Classes", "color": rgb("FFE500")}, {"query": "path:Tickers", "color": rgb("00D4FF")}, {"query": "path:Pushed", "color": rgb("FF4FD8")}, {"query": "path:YouTube", "color": rgb("00FFA3")}, {"query": "path:Reads", "color": rgb("8B5CF6")}], "collapse-display": True, "showArrow": False, "textFadeMultiplier": 0, "nodeSizeMultiplier": 1.3, "lineSizeMultiplier": 1, "collapse-forces": True, "centerStrength": 0.5, "repelStrength": 12, "linkStrength": 1, "linkDistance": 180, "scale": 0.7, "close": True}, open(cfg + "/graph.json", "w"))
    log("vault index", len(by), "names", len(classes), "classes")
    # the iMac gets a copy. iCloud would reach the phone too, but macOS refuses a background job there (measured 1 Nov: Operation not permitted); on the phone and iPad the map page is the same picture.
    try: subprocess.run(["/usr/bin/rsync", "-a", "--delete", "--exclude", ".obsidian/workspace*", "-e", "ssh -i " + HOME + "/.ssh/id_imac -o BatchMode=yes -o ConnectTimeout=5", VAULT + "/", "alanharvey@192.168.0.204:News\\ Brain/"], capture_output=True, timeout=60)
    except Exception as e: log("no copy to the iMac", str(e)[:120])

def judge_alive(pid):
    try: return "judge.py" in subprocess.run(["/bin/ps", "-p", str(pid), "-o", "command="], capture_output=True, text=True, timeout=5).stdout
    except Exception: return False

def judge_start():
    # 20 Dec 2026 (dispatch SCINTILLA-20261220-MKT21 D). Alan: "I like the rules, but also ... there should be some ... discretion on things that come in".
    # judge.py keeps the free local model loaded and reads every new card for the few that cannot wait (a CRITICAL copy goes to the phone at once);
    # it runs about 14.5 minutes, so every tick starts the next one. Its own session, so it outlives the tick; log ~/Library/Logs/scintilla-judge.log
    j = SUP + "/judge.py"; llm = SUP + "/llm/venv/bin/python"
    if not (os.path.exists(j) and os.path.exists(llm)) or os.path.exists(WORK + "/judge.off"): return
    try:
        if judge_alive(int(open(WORK + "/judge.pid").read().strip() or 0)): return
    except (OSError, ValueError): pass
    with open(HOME + "/Library/Logs/scintilla-judge.log", "a") as out:
        subprocess.Popen([llm, j], stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT, start_new_session=True, cwd=SUP)
    log("judge started")

def tick():
    lock = WORK + "/tick.lock"
    try: judge_start()
    except Exception as e: log("judge start error", str(e)[:160])
    try:
        if os.path.exists(lock) and time.time() - os.path.getmtime(lock) < 3000: return
        open(lock, "w").write(str(os.getpid()))
        try: backup_check()
        except Exception as e: log("backup check error", str(e)[:160])
        try: light_lines()
        except Exception as e: log("lines error", str(e)[:160])
        reads_due(); kept(); videos()
        try: vault_index()
        except Exception as e: log("vault index error", str(e)[:200])
    finally:
        try: os.remove(lock)
        except OSError: pass
if __name__ == "__main__":
    a = sys.argv[1:] or ["tick"]
    if a[0] == "tick": tick()
    elif a[0] == "videos": videos(limit=int(a[1]) if len(a) > 1 else MAX_VIDEOS_PER_TICK, hours=int(a[2]) if len(a) > 2 else 48)
    elif a[0] == "read": make_read(a[1], int(a[2]) if len(a) > 2 else 24, stamp=a[3] if len(a) > 3 else None)
    elif a[0] == "kept": kept()
    elif a[0] == "lines": light_lines(int(a[1]) if len(a) > 1 else 12)
    elif a[0] == "vault": vault_index()
    elif a[0] == "testworker":   # BRAIN_WORKERS=codex brain.py testworker <folder with TASK.md inputs>: does this worker finish a real job?
        f = a[1]; print(run_worker("test-" + WORKERS[0], f, open(f + "/TASK.md").read(), "read.json", timeout=600))
