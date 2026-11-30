import test from "node:test";
import assert from "node:assert/strict";
import { reorderTestimonials } from "../utils/testimonialOrder.js";

const list = [
  { _id: "f1", category: "formation" },
  { _id: "p1", category: "pfe" },
  { _id: "f2", category: "formation" },
  { _id: "s1", category: "summer-camp" },
  { _id: "f3", category: "formation" },
];
const ids = (items) => items.map((item) => item._id);

test("reorders one category inside its own places, other categories untouched", () => {
  const next = reorderTestimonials(list, "formation", ["f3", "f1", "f2"]);
  assert.deepEqual(ids(next), ["f3", "p1", "f1", "s1", "f2"]);
  assert.deepEqual(ids(list), ["f1", "p1", "f2", "s1", "f3"], "input not mutated");
  assert.equal(next[0], list[4], "same element objects are kept");
});

test("ObjectId-like ids are compared as strings", () => {
  const withObjects = [{ _id: { toString: () => "a" }, category: "pfe" }, { _id: { toString: () => "b" }, category: "pfe" }];
  const next = reorderTestimonials(withObjects, "pfe", ["b", "a"]);
  assert.equal(String(next[0]._id), "b");
});

test("same order and single-item category are accepted", () => {
  assert.deepEqual(ids(reorderTestimonials(list, "formation", ["f1", "f2", "f3"])), ids(list));
  assert.deepEqual(ids(reorderTestimonials(list, "pfe", ["p1"])), ids(list));
  assert.deepEqual(reorderTestimonials(list, "unknown", []), list);
});

test("a stale or incomplete list is refused with 409", () => {
  for (const bad of [["f1", "f2"], ["f1", "f2", "f3", "f4"], ["f1", "f1", "f2"], ["f1", "f2", "p1"]]) {
    assert.throws(() => reorderTestimonials(list, "formation", bad), (error) => error.statusCode === 409, JSON.stringify(bad));
  }
});

test("invalid input is refused with 400", () => {
  assert.throws(() => reorderTestimonials(list, "autre", ["f1"]), (error) => error.statusCode === 400);
  assert.throws(() => reorderTestimonials(list, "formation", "f1,f2,f3"), (error) => error.statusCode === 400);
  assert.throws(() => reorderTestimonials(list, "formation", [{ $gt: "" }, "f2", "f3"]), (error) => error.statusCode === 400);
  assert.throws(() => reorderTestimonials(list, { $ne: "" }, []), (error) => error.statusCode === 400);
});
