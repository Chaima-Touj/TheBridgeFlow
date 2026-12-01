import test from "node:test";
import assert from "node:assert/strict";
import { isPrivateUploadPath } from "../utils/privateUploads.js";

test("private folders are blocked however the path is written", () => {
  for (const p of [
    "/private/student-works/x.pdf", "/PRIVATE/student-works/x.pdf", "/%70rivate/student-works/x.pdf",
    "/./private/x.pdf", "//private/x.pdf", "/testimonials/../private/x.pdf", "/%2e/private/x.pdf",
    "\\private\\x.pdf", "/tmp-uploads/a.mp4.10.part", "/private", "/%E0%A4%A",
  ]) assert.equal(isPrivateUploadPath(p), true, p);
});

test("public uploads stay reachable", () => {
  for (const p of ["/testimonials/a.mp4", "/cv-demo.pdf", "/privately-public.png", "/news/private.png"]) {
    assert.equal(isPrivateUploadPath(p), false, p);
  }
});
