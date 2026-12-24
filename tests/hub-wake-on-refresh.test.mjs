import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const page = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

/* WAKE ON REFRESH (24 Dec 2026) — slice the four pure functions out of the page, the way hub-self-update.test.mjs
   slices hubSelfUpdatePlan, and check the bedtime is the database's own rule (fly_awake_now: awake Mon-Fri 03:50-21:15
   New York time). The live half (the wake switch, the computers) is checked by staging/hub-wake-on-refresh-20261224. */
const NAMES = ["scWakeClock", "scWakeBedtime", "scWakeBackAt", "scWakeLoadPlan"];
const slice = (name) => {
  const s = page.search(new RegExp("^function " + name + "\\b", "m"));
  assert.ok(s >= 0, name + " is declared with `function` at column 0");
  return page.slice(s, page.indexOf("\n}\n", s) + 3);
};
const { scWakeBedtime, scWakeBackAt, scWakeLoadPlan } =
  new Function(NAMES.map(slice).join("") + "return { " + NAMES.join(", ") + " };")();
const at = (iso) => new Date(iso);

test("bedtime is the database's rule: awake Mon-Fri 03:50-21:15 New York time, asleep otherwise", () => {
  assert.equal(scWakeBedtime(at("2027-01-04T03:49:00-05:00")), true, "Monday 03:49");
  assert.equal(scWakeBedtime(at("2027-01-04T03:50:00-05:00")), false, "Monday 03:50");
  assert.equal(scWakeBedtime(at("2027-01-04T12:00:00-05:00")), false, "Monday noon");
  assert.equal(scWakeBedtime(at("2027-01-04T21:14:00-05:00")), false, "Monday 21:14");
  assert.equal(scWakeBedtime(at("2027-01-04T21:15:00-05:00")), true, "Monday 21:15");
  assert.equal(scWakeBedtime(at("2027-01-08T22:00:00-05:00")), true, "Friday night");
  assert.equal(scWakeBedtime(at("2027-01-09T12:00:00-05:00")), true, "Saturday noon");
  assert.equal(scWakeBedtime(at("2027-01-10T23:59:00-05:00")), true, "Sunday night");
  assert.equal(scWakeBedtime(at("2027-01-11T00:00:00-05:00")), true, "Monday midnight");
  assert.equal(scWakeBedtime(at("2026-12-24T00:20:00-05:00")), true, "Thursday 24 Dec 00:20, the night this was built");
});

test("summer time is New York's clock, not UTC's", () => {
  assert.equal(scWakeBedtime(at("2027-07-12T03:49:00-04:00")), true, "Monday 03:49 EDT");
  assert.equal(scWakeBedtime(at("2027-07-12T03:50:00-04:00")), false, "Monday 03:50 EDT");
  assert.equal(scWakeBedtime(at("2027-07-12T21:15:00-04:00")), true, "Monday 21:15 EDT");
});

test("the asleep line says when they wake by themselves", () => {
  assert.equal(scWakeBackAt(at("2027-01-04T22:00:00-05:00")), "03:50", "Monday night: Tuesday 03:50");
  assert.equal(scWakeBackAt(at("2027-01-05T02:00:00-05:00")), "03:50", "Tuesday 02:00: the same morning");
  assert.equal(scWakeBackAt(at("2027-01-08T22:00:00-05:00")), "Mon 03:50", "Friday night: Monday");
  assert.equal(scWakeBackAt(at("2027-01-09T12:00:00-05:00")), "Mon 03:50", "Saturday: Monday");
  assert.equal(scWakeBackAt(at("2027-01-10T12:00:00-05:00")), "03:50", "Sunday: the next morning");
});

test("a page load wakes them only when a person opened it in the bedtime", () => {
  const base = { framed: false, bedtime: true, webdriver: false, hidden: false, autoReload: false };
  assert.equal(scWakeLoadPlan(base), "wake");
  assert.equal(scWakeLoadPlan({ ...base, bedtime: false }), "none", "daytime: nothing at all");
  assert.equal(scWakeLoadPlan({ ...base, framed: true }), "none", "inside a Station pane: nothing at all");
  assert.equal(scWakeLoadPlan({ ...base, webdriver: true }), "look", "a test browser only looks");
  assert.equal(scWakeLoadPlan({ ...base, hidden: true }), "look", "a page that loads hidden only looks");
  assert.equal(scWakeLoadPlan({ ...base, autoReload: true }), "look", "the 3-5 am night reload only looks");
});

test("the page asks only the one switch the web key may call, and never from a test browser or a frame", () => {
  const s = page.indexOf("\nfunction scWakeClock");
  const code = page.slice(s, page.indexOf("</script>", s));
  assert.match(code, /\/rest\/v1\/rpc\/fly_wake_request"/);
  assert.doesNotMatch(code, /fly_wake_apply|fly_sleep_tick|machines\.dev/);
  assert.match(code, /if \(webdriver\) return;/, "a test browser never asks");
  assert.match(code, /if \(framed\) return;/, "inside another page it does nothing");
  assert.match(code, /hubKeepPlace = marked;/, "the night reload is marked so it only looks");
  assert.match(code, /\+ "\/universe"/, "it looks at the small list, not /health (503 at night even when up)");
});

test("the night reload still calls hubKeepPlace right before it reloads (that call is what marks it)", () => {
  assert.match(page, /hubKeepPlace\(\); location\.reload\(\);/);
  assert.equal(page.match(/hubKeepPlace\(\);/g).length, 1, "hubKeepPlace is called in one place only, the night reload");
});
