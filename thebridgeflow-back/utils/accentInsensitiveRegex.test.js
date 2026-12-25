import assert from "node:assert/strict";
import test from "node:test";
import { accentInsensitivePattern } from "./accentInsensitiveRegex.js";

const matches = (search, value) => new RegExp(accentInsensitivePattern(search), "i").test(value);

test("finds a name whatever the accents typed", () => {
  assert.equal(matches("emilie", "Émilie Ben Ali"), true);
  assert.equal(matches("Émilie", "emilie ben ali"), true);
  assert.equal(matches("francois", "François"), true);
  assert.equal(matches("etudiant 007", "Étudiant 007"), true);
  assert.equal(matches("amel", "Sami"), false);
});

test("keeps regex syntax typed by the user literal", () => {
  assert.equal(matches("a.b", "axb"), false);
  assert.equal(matches("a.b", "a.b"), true);
  assert.equal(matches("(x", "(x"), true);
  assert.doesNotThrow(() => new RegExp(accentInsensitivePattern("[*+?^${}()|\\]")));
});

test("a name typed exactly as stored is found even with an accent outside the list", () => {
  assert.equal(matches("Håkon", "Håkon"), true);
  assert.equal(matches("Nūr", "Nūr Ben Ali"), true);
  assert.equal(matches("İlyes", "İlyes"), true);
  assert.equal(matches("Ōmar", "Ōmar"), true);
});
