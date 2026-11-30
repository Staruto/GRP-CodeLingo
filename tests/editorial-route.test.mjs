import assert from "node:assert/strict";
import { test } from "node:test";

// Run against a local production preview (npm run build, then npm start).
const origin = process.env.CODELINGO_TEST_ORIGIN;

test("direct mock editorial requests enforce the gate in HTML and RSC responses", { skip: !origin }, async () => {
  for (const headers of [{}, { RSC: "1" }]) {
    const response = await fetch(new URL("/editorial/CL013", origin), { headers });
    assert.equal(response.status, 200);
    const locked = await response.text();
    assert.match(locked, /Submit an attempt to unlock the editorial/);
    assert.doesNotMatch(locked, /O\(log n\)|Doubling the starting value|explanation-heading/);
    const trace = await fetch(new URL("/editorial/CL014", origin), { headers });
    assert.equal(trace.status, 200);
    const traceLocked = await trace.text();
    assert.match(traceLocked, /Submit an attempt to unlock the editorial/);
    assert.doesNotMatch(traceLocked, /Start a trace table|explanation-heading/);
    for (const [slug, explanation] of [["CL001", "Start with the two assignments"], ["CL002", "last valid index"]]) {
      const unlocked = await fetch(new URL("/editorial/" + slug, origin), { headers });
      assert.equal(unlocked.status, 200);
      assert.match(await unlocked.text(), new RegExp(explanation));
    }
  }
});
