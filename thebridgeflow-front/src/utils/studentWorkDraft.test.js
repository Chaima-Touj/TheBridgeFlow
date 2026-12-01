import test from "node:test";
import assert from "node:assert/strict";
import { changedFields, draftPayload, hasDraftContent, isCompleteDriveLink } from "./studentWorkDraft.js";

const EMPTY = { kind: "report", reportType: "stage", title: "", summary: "", university: "", year: "", company: "", domain: "", technologies: [], thumbnail: "", media: { provider: "google_drive", driveUrl: "", upload: "" } };

test("an empty form is not a draft yet; any typed field makes it one", () => {
  assert.equal(hasDraftContent(draftPayload(EMPTY)), false);
  assert.equal(hasDraftContent(draftPayload({ ...EMPTY, company: "Vermeg" })), true);
  assert.equal(hasDraftContent(draftPayload({ ...EMPTY, technologies: ["React"] })), true);
});

test("incomplete values wait (Drive link, year), complete ones are sent", () => {
  const typing = draftPayload({ ...EMPTY, year: "202", media: { provider: "google_drive", driveUrl: "https://drive.goo" }, thumbnail: "https://drive" });
  assert.equal("year" in typing, false);
  assert.equal("media" in typing, false);
  assert.equal("thumbnail" in typing, false);
  const done = draftPayload({ ...EMPTY, year: "2026", media: { provider: "google_drive", driveUrl: " https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view " } });
  assert.equal(done.year, 2026);
  assert.deepEqual(done.media, { provider: "google_drive", driveUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view" });
  assert.deepEqual(draftPayload({ ...EMPTY, media: { provider: "upload", upload: "private/student-works/x.pdf" } }).media, { provider: "upload", upload: "private/student-works/x.pdf" });
  assert.equal(draftPayload({ ...EMPTY, kind: "presentation", reportType: "stage" }).reportType, "pfe");
});

test("Drive, Docs and Slides links are recognised", () => {
  assert.equal(isCompleteDriveLink("https://docs.google.com/presentation/d/1AbCdEfGhIjKlMn/edit"), true);
  assert.equal(isCompleteDriveLink("https://drive.google.com/open?id=1AbCdEfGhIjKlMn"), true);
  assert.equal(isCompleteDriveLink("https://example.com/file/d/1AbCdEfGhIjKlMn"), false);
});

test("only changed fields are sent", () => {
  const saved = draftPayload({ ...EMPTY, title: "Rapport", technologies: ["React"] });
  const next = draftPayload({ ...EMPTY, title: "Rapport", technologies: ["React", "Node.js"], company: "Sofrecom" });
  assert.deepEqual(changedFields(next, saved), { company: "Sofrecom", technologies: ["React", "Node.js"] });
  assert.deepEqual(changedFields(saved, saved), {});
});
