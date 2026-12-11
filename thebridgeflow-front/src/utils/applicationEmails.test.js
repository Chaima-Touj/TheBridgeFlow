import test from "node:test";
import assert from "node:assert/strict";
import { getApplicationStudentEmails } from "./applicationEmails.js";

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
