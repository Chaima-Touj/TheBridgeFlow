import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import StudentWork from "../models/studentWork.model.js";
import StudentWorkDownload from "../models/studentWorkDownload.model.js";
import { mediaStore } from "../services/mediaUpload.service.js";
import { prepareMedia, prepareWork, recordWorkDownload } from "../services/studentWork.service.js";

const DRIVE_MEDIA = { provider: "google_drive", driveUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view", embedUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMn/preview", file: "", mimeType: "", size: 0 };
const chain = (value) => ({ sort: () => chain(value), select: () => chain(value), lean: async () => value });

test("an edit never changes the order (only PUT /order does)", async () => {
  const current = { _id: "6a0000000000000000000001", kind: "report", reportType: "stage", title: "A", technologies: [], thumbnail: "", media: DRIVE_MEDIA, order: 3, isPublished: true };
  const data = await prepareWork({ title: "A corrigé", order: 0 }, { current });
  assert.equal(data.order, 3);
  assert.equal(data.title, "A corrigé");
});

test("a new work goes after the others of its kind", async (t) => {
  t.mock.method(StudentWork, "findOne", () => chain({ order: 4 }));
  const data = await prepareWork({ kind: "presentation", title: "Nouvelle", order: 0, media: { provider: "google_drive", driveUrl: DRIVE_MEDIA.driveUrl } });
  assert.equal(data.order, 5);
  t.mock.method(StudentWork, "findOne", () => chain(null));
  const first = await prepareWork({ kind: "presentation", title: "Première", media: { provider: "google_drive", driveUrl: DRIVE_MEDIA.driveUrl } });
  assert.equal(first.order, 0);
});

test("uploaded file references are stored in their canonical lowercase form", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "works-"));
  const file = path.join(dir, "a.pdf");
  fs.writeFileSync(file, "%PDF-1.4 test");
  t.mock.method(mediaStore, "storedWorkExists", async () => true);
  t.mock.method(mediaStore, "storedWorkPath", () => file);
  const media = await prepareMedia({ provider: "upload", upload: "private/student-works/3F2B8C1E-5A6D-4E7F-9A0B-1C2D3E4F5A6B.PDF" });
  assert.equal(media.file, "private/student-works/3f2b8c1e-5a6d-4e7f-9a0b-1c2d3e4f5a6b.pdf");
  assert.equal(media.mimeType, "application/pdf");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("Drive download links work for every accepted link format", async (t) => {
  t.mock.method(StudentWorkDownload, "create", async () => ({}));
  const work = (driveUrl) => ({ _id: "6a0000000000000000000002", title: "R", kind: "report", reportType: "pfe", media: { provider: "google_drive", driveUrl } });
  const user = { _id: "6a0000000000000000000003", name: "Test", email: "t@example.com" };
  const legacy = await recordWorkDownload(work("https://docs.google.com/file/d/1AbCdEfGhIjKlMn/edit"), user);
  assert.equal(legacy.url, "https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMn");
  const slides = await recordWorkDownload(work("https://docs.google.com/presentation/d/1AbCdEfGhIjKlMn/edit"), user);
  assert.equal(slides.url, "https://docs.google.com/presentation/d/1AbCdEfGhIjKlMn/export/pdf");
  const doc = await recordWorkDownload(work("https://docs.google.com/document/d/1AbCdEfGhIjKlMn/edit"), user);
  assert.equal(doc.url, "https://docs.google.com/document/d/1AbCdEfGhIjKlMn/export?format=pdf");
  const file = await recordWorkDownload(work("https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view"), user);
  assert.equal(file.url, "https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMn");
});

test("a draft can be saved incomplete, publishing requires a title and a document", async (t) => {
  t.mock.method(StudentWork, "findOne", () => chain(null));
  const draft = await prepareWork({ kind: "report", reportType: "pfe", title: "", technologies: ["React"] });
  assert.equal(draft.isPublished, false);
  assert.equal(draft.title, "");
  assert.equal(draft.media, undefined);
  await assert.rejects(prepareWork({ kind: "report", reportType: "pfe", title: "", isPublished: true, media: { provider: "google_drive", driveUrl: DRIVE_MEDIA.driveUrl } }), /titre/);
  await assert.rejects(prepareWork({ kind: "report", reportType: "pfe", title: "Rapport", isPublished: true }), /document/);
  const current = { _id: "6a0000000000000000000004", kind: "report", reportType: "pfe", title: "Brouillon", technologies: [], thumbnail: "", order: 2, isPublished: false };
  await assert.rejects(prepareWork({ isPublished: true }, { current }), /document/);
  const published = await prepareWork({ isPublished: true, media: { provider: "google_drive", driveUrl: DRIVE_MEDIA.driveUrl } }, { current });
  assert.equal(published.isPublished, true);
  assert.equal(published.media.provider, "google_drive");
});
