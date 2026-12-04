import test from "node:test";
import assert from "node:assert/strict";
import { buildCurriculumMonths, truncateCurriculumContent } from "./pricingCurriculum.js";

test("groups curriculum weeks into the two four-week months and keeps meaningful phases", () => {
  const months = buildCurriculumMonths([
    { week: 5, phase: "Backend", content: "Week five" },
    { week: 1, phase: "Frontend", content: "Week one" },
    { week: 4, phase: "Frontend", content: "Week four" },
    { week: 6, phase: "Backend", content: "Week six" },
  ]);

  assert.deepEqual(months.map(({ month, phase, weeks }) => ({
    month,
    phase,
    weekNumbers: weeks.map(({ week }) => week),
  })), [
    { month: 1, phase: "Frontend", weekNumbers: [1, 4] },
    { month: 2, phase: "Backend", weekNumbers: [5, 6] },
  ]);
});

test("omits generic phases and does not invent a second month for four-week programs", () => {
  const months = buildCurriculumMonths([
    { week: 1, phase: "Month 1", content: "One" },
    { week: 2, phase: "Month 1", content: "Two" },
    { week: 3, phase: "Month 1", content: "Three" },
    { week: 4, phase: "Month 1", content: "Four" },
  ]);

  assert.equal(months.length, 1);
  assert.equal(months[0].phase, "");
  assert.deepEqual(buildCurriculumMonths(null), []);
});

test("truncates curriculum bullets at a clean word boundary near 70 characters", () => {
  const content = "Introduction à Flutter – Prise en main de Dart – Installation de Flutter – Architecture de base d'une application Flutter";
  const result = truncateCurriculumContent(content);

  assert.ok(result.length <= 70);
  assert.ok(result.endsWith("…"));
  assert.equal(truncateCurriculumContent("Contenu court"), "Contenu court");
});
