import test from "node:test";
import assert from "node:assert/strict";
import { buildApplicationStudentEmailsPdf, getApplicationStudentEmails } from "./applicationEmails.js";

test("returns unique, trimmed emails for students with applications", () => {
  assert.deepEqual(getApplicationStudentEmails([
    { studentId: { email: " sara@example.com " } },
    { studentId: { email: "SARA@example.com" } },
    { studentId: { email: "yassine@example.com" } },
    { studentId: { email: "" } },
    { studentId: null },
    {},
  ]), ["sara@example.com", "yassine@example.com"]);
});

test("builds a plain email-list PDF with the provided heading", () => {
  const { doc, emails, title, filename } = buildApplicationStudentEmailsPdf([
    { studentId: { email: " sara@example.com " } },
    { studentId: { email: "SARA@example.com" } },
    { studentId: { email: "yassine@example.com" } },
  ], {
    title: "Emails des étudiants ayant postulé",
    filename: "candidatures-emails.pdf",
  });

  const output = doc.output();
  assert.deepEqual(emails, ["sara@example.com", "yassine@example.com"]);
  assert.equal(title, "Emails des étudiants ayant postulé");
  assert.equal(filename, "candidatures-emails.pdf");
  assert.ok(output.includes("Emails des étudiants ayant postulé"));
  assert.ok(output.includes("sara@example.com"));
  assert.ok(output.includes("yassine@example.com"));
  assert.equal(output.includes("SARA@example.com"), false);
});
