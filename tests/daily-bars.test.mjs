import test from "node:test";
import assert from "node:assert/strict";
import { groupsOf, readDaily, GROUP } from "../supabase/functions/_shared/daily-bars.mjs";

const names = Array.from({ length: 590 }, (_, i) => "N" + i);
test("590 names take six reads: far under Supabase's 30 function-to-function calls a minute", () => {
  const g = groupsOf(names);
  assert.equal(GROUP, 100); assert.equal(g.length, 6); assert.deepEqual(g.flat(), names); assert.deepEqual(groupsOf([]), []);
});
test("a name with no bars is a known state; a read that never answers is a failure for every name in it", async () => {
  const got = await readDaily(async () => ({ candles: { A: { series: [{ t: 1, c: 2 }] }, B: { series: [] } } }), ["A", "B", "C"], 5, 0);
  assert.deepEqual(got, { A: { bars: [{ t: 1, c: 2 }], failed: null }, B: { bars: [], failed: null }, C: { bars: [], failed: null } });
  let calls = 0;
  const bad = await readDaily(async () => { calls++; throw new Error("chart 503"); }, ["A", "B"], 5, 0);
  assert.equal(calls, 2); assert.deepEqual(bad, { A: { bars: [], failed: "chart 503" }, B: { bars: [], failed: "chart 503" } });
});
test("one failed try is asked again, and the address carries every name once", async () => {
  let calls = 0, path = "";
  const got = await readDaily(async (p) => { path = p; if (!calls++) throw new Error("x"); return { candles: { "BRK-B": { series: [{ t: 1 }] } } }; }, ["BRK-B", "MOG.A"], 90, 0);
  assert.equal(calls, 2); assert.equal(got["BRK-B"].bars.length, 1);
  assert.equal(path, "/candles-multi?symbols=BRK-B,MOG.A&tf=1d&limit=90");
});
