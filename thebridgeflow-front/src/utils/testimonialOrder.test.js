import test from "node:test";
import assert from "node:assert/strict";
import { applyCategoryOrder, moveId, sameOrder } from "./testimonialOrder.js";

test("moveId moves forward, backward, to the start, and clamps the target", () => {
  const ids = ["a", "b", "c", "d"];
  assert.deepEqual(moveId(ids, "a", 2), ["b", "c", "a", "d"]);
  assert.deepEqual(moveId(ids, "d", 1), ["a", "d", "b", "c"]);
  assert.deepEqual(moveId(ids, "c", 0), ["c", "a", "b", "d"]);
  assert.deepEqual(moveId(ids, "b", 99), ["a", "c", "d", "b"]);
  assert.deepEqual(moveId(ids, "b", -3), ["b", "a", "c", "d"]);
  assert.equal(moveId(ids, "b", 1), ids, "same place: same array");
  assert.equal(moveId(ids, "zz", 0), ids, "unknown id: same array");
  assert.deepEqual(ids, ["a", "b", "c", "d"], "input not mutated");
});

test("applyCategoryOrder keeps the other categories in place", () => {
  const list = [
    { _id: "f1", category: "formation" },
    { _id: "p1", category: "pfe" },
    { _id: "f2", category: "formation" },
    { _id: "f3", category: "formation" },
  ];
  const next = applyCategoryOrder(list, "formation", ["f3", "f1", "f2"]);
  assert.deepEqual(next.map((item) => item._id), ["f3", "p1", "f1", "f2"]);
  assert.equal(next[1], list[1]);
  assert.equal(applyCategoryOrder(list, "formation", ["f1", "f2"]), list, "incomplete list ignored");
  assert.equal(applyCategoryOrder(list, "formation", ["f1", "f1", "f2"]), list, "duplicates ignored");
});

test("sameOrder compares ids position by position", () => {
  assert.equal(sameOrder(["a", "b"], ["a", "b"]), true);
  assert.equal(sameOrder(["a", "b"], ["b", "a"]), false);
  assert.equal(sameOrder(["a"], ["a", "b"]), false);
});
