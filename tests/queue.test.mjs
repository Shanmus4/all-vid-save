import { test } from "node:test";
import assert from "node:assert/strict";
import { createQueue } from "../extension/src/queue.js";

const tick = () => new Promise((r) => setTimeout(r, 5));

test("front job on an idle queue does not crash or lose jobs", async () => {
  const seen = [];
  const q = createQueue(2, async (j) => { seen.push(j); });
  q.add("a", true);
  await tick();
  assert.deepEqual(seen, ["a"]);
});

test("runs at most the limit at once and runs everything", async () => {
  let live = 0, peak = 0; const done = [];
  const q = createQueue(2, async (j) => { live++; peak = Math.max(peak, live); await tick(); live--; done.push(j); });
  for (const j of [1, 2, 3, 4, 5]) q.add(j);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(peak, 2);
  assert.deepEqual(done.sort(), [1, 2, 3, 4, 5]);
});

test("front job goes before waiting ones", async () => {
  const order = [];
  const q = createQueue(1, async (j) => { order.push(j); await tick(); });
  q.add("first"); q.add("late"); q.add("urgent", true);
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(order, ["first", "urgent", "late"]);
});

test("a failing job does not stall the queue", async () => {
  const order = [];
  const q = createQueue(1, async (j) => { if (j === "bad") throw new Error("x"); order.push(j); });
  q.add("bad"); q.add("ok");
  await tick(); await tick();
  assert.deepEqual(order, ["ok"]);
});
