import test from "node:test";
import assert from "node:assert/strict";
import { largestTextFromItems, pageTextFromItems } from "./pdfTextParse.js";

test("page text keeps the PDF line breaks", () => {
  const items = [
    { str: "Université de Test", hasEOL: true },
    { str: "Rapport de", hasEOL: false }, { str: "  Projet", hasEOL: true },
    { str: "", hasEOL: true }, { str: "", hasEOL: true }, { str: "Année 2021-2022", hasEOL: false },
  ];
  assert.equal(pageTextFromItems(items), "Université de Test\nRapport de Projet\n\nAnnée 2021-2022");
});

test("the title candidate is the text in the largest characters", () => {
  const items = [
    { str: "Université de Test", height: 10 },
    { str: "Plateforme de gestion", height: 20 }, { str: "des stages", height: 18 },
    { str: "Année 2021-2022", height: 10 }, { str: " ", height: 30 },
  ];
  assert.equal(largestTextFromItems(items), "Plateforme de gestion des stages");
  assert.equal(largestTextFromItems([]), "");
});
