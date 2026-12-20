import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_OFFER_SORT, OFFER_SEARCH_MAX_LENGTH, OFFER_SORTS,
  offerSearchFields, offerSearchRegex, offerSearchText, parseOfferPagination, publicOfferFilter, resolveOfferSort,
} from "../utils/offerQuery.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { escapeRegex as candidateEscapeRegex } from "../utils/candidateFollowUp.js";
import { escapeRegex as participationEscapeRegex } from "../utils/validateEventParticipationRequest.js";

test("a single escapeRegex implementation is shared", () => {
  assert.equal(candidateEscapeRegex, escapeRegex);
  assert.equal(participationEscapeRegex, escapeRegex);
  assert.equal(escapeRegex("a.b*(c)[d]{e}+?^$|\\"), "a\\.b\\*\\(c\\)\\[d\\]\\{e\\}\\+\\?\\^\\$\\|\\\\");
});

test("search text accepts strings only and is capped to 100 characters", () => {
  assert.equal(offerSearchText("  react  "), "react");
  assert.equal(offerSearchText(["react", "node"]), "");
  assert.equal(offerSearchText({ $ne: "" }), "");
  assert.equal(offerSearchText(undefined), "");
  assert.equal(offerSearchText(42), "");
  assert.equal(offerSearchText("x".repeat(500)).length, OFFER_SEARCH_MAX_LENGTH);
  assert.equal(offerSearchText(`${"a".repeat(99)}   b`), "a".repeat(99));
});

test("search regex is escaped and case-insensitive", () => {
  assert.equal(offerSearchRegex("   "), null);
  assert.equal(offerSearchRegex(["(a+)+$"]), null);
  const regex = offerSearchRegex("C++ (junior)");
  assert.deepEqual(regex, { $regex: "C\\+\\+ \\(junior\\)", $options: "i" });
  assert.equal(new RegExp(regex.$regex, regex.$options).test("Développeur c++ (Junior)"), true);
  // Motif catastrophique neutralisé : simple texte littéral.
  const evil = offerSearchRegex("(a+)+$");
  assert.equal(new RegExp(evil.$regex, "i").test("aaaa"), false);
  assert.equal(new RegExp(evil.$regex, "i").test("(a+)+$"), true);
});

test("short domain searches stay scoped to the domain", () => {
  const regex = offerSearchRegex("ai");
  assert.deepEqual(offerSearchFields("ai", regex), [{ domain: regex }]);
  assert.deepEqual(offerSearchFields("bi", regex), [{ domain: regex }]);
  assert.equal(offerSearchFields("business", regex).some((field) => field.description), true);
});

test("sort is whitelisted to the values sent by the front", () => {
  assert.equal(resolveOfferSort(undefined), DEFAULT_OFFER_SORT);
  assert.equal(resolveOfferSort("recent"), "-createdAt -_id");
  assert.equal(resolveOfferSort("oldest"), "createdAt _id");
  assert.equal(resolveOfferSort("relevance"), "-views -createdAt -_id");
  assert.equal(resolveOfferSort("-createdAt"), DEFAULT_OFFER_SORT);
  for (const unsafe of ["-password", "companyId", "__proto__", "toString", "constructor", ["recent"], { a: 1 }, ""]) {
    assert.equal(resolveOfferSort(unsafe), DEFAULT_OFFER_SORT);
  }
  assert.equal(Object.isFrozen(OFFER_SORTS), true);
});

test("pagination falls back to defaults instead of NaN", () => {
  assert.deepEqual(parseOfferPagination({}), { pageNum: 1, limitNum: 9, skip: 0 });
  assert.deepEqual(parseOfferPagination({ page: "3", limit: "12" }), { pageNum: 3, limitNum: 12, skip: 24 });
  // Numéro de page énorme : borné, jamais de skip hors de l'entier 64 bits.
  const huge = parseOfferPagination({ page: "99999999999999999999", limit: "50" });
  assert.ok(huge.pageNum <= 10000 && Number.isSafeInteger(huge.skip), JSON.stringify(huge));
  assert.deepEqual(parseOfferPagination({ page: "abc", limit: "xyz" }), { pageNum: 1, limitNum: 9, skip: 0 });
  assert.deepEqual(parseOfferPagination({ page: "-2", limit: "0" }), { pageNum: 1, limitNum: 9, skip: 0 });
  assert.deepEqual(parseOfferPagination({ page: ["2"], limit: "300" }), { pageNum: 1, limitNum: 50, skip: 0 });
});

test("public filter is a fresh object each time", () => {
  const first = publicOfferFilter();
  delete first.$or;
  assert.deepEqual(publicOfferFilter(), { $or: [{ isActive: true }, { isActive: { $exists: false } }] });
});
