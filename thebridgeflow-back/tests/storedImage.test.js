import test from "node:test";
import assert from "node:assert/strict";
import {
  IMMUTABLE_CACHE_CONTROL,
  SHORT_CACHE_CONTROL,
  STORED_IMAGE_KINDS,
  STORED_IMAGE_NOT_FOUND,
  etagMatches,
  isStoredRasterImage,
  parseStoredImageUrl,
  publicCeremonyProject,
  publicEventFeedback,
  publicImageValue,
  publicNews,
  publicSettings,
  publicTestimonialScreenshot,
  resolveImageInput,
  settingsPayload,
  storedImageCacheControl,
  storedImageUrl,
  storedImageVersion,
} from "../utils/storedImage.js";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/";
const SVG = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=";
const DRIVE = "https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOp&sz=w1000";
const ID = "6afce1a2160482bcc3cbb63e";
const OTHER_ID = "6a9a79d2a6004008b020c92a";
const URL_PATTERN = /^\/api\/images\/([a-z-]+)\/([a-f0-9]{24})\?v=([a-f0-9]{12})$/;

test("raster data URIs only: png, jpeg, webp, gif — never svg", () => {
  for (const value of [
    PNG, JPEG,
    "data:image/jpg;base64,AAAA",
    "data:image/webp;base64,UklGRg==",
    "data:image/gif;base64,R0lGODlh",
    "DATA:IMAGE/PNG;BASE64,iVBORw0K",
    "data:image/png;base64,iVBO\nRw0K",
  ]) {
    assert.equal(isStoredRasterImage(value), true, value.slice(0, 30));
  }
  for (const value of [
    SVG,
    "data:image/svg+xml,<svg/>",
    "data:text/html;base64,PGgxPg==",
    "data:image/png;base64,<script>",
    "data:image/png,iVBORw0K",
    "data:image/png;base64,",
    DRIVE,
    "/images/news-thumbs/a.jpg",
    "/uploads/testimonials/a.mp4",
    "https://9antra.tn/og-default.png",
    "",
    null,
    undefined,
    42,
    { value: PNG },
  ]) {
    assert.equal(isStoredRasterImage(value), false, String(value).slice(0, 30));
  }
});

test("version = first 12 hex characters of the sha1 of the stored string", () => {
  assert.equal(storedImageVersion("abc"), "a9993e364706");
  assert.match(storedImageVersion(PNG), /^[a-f0-9]{12}$/);
  assert.equal(storedImageVersion(PNG), storedImageVersion(`${PNG}`));
  assert.notEqual(storedImageVersion(PNG), storedImageVersion(JPEG));
});

test("public URL: /api/images/<kind>/<id>?v=<version>", () => {
  const url = storedImageUrl("news", ID, PNG);
  assert.equal(url, `/api/images/news/${ID}?v=${storedImageVersion(PNG)}`);
  // ObjectId (toString) et majuscules : identifiant hexadécimal en minuscules.
  assert.equal(storedImageUrl("ceremony", { toString: () => ID.toUpperCase() }, PNG), `/api/images/ceremony/${ID}?v=${storedImageVersion(PNG)}`);
  // Jamais confondue avec un lien Drive par le front (videoUrls.js).
  for (const kind of STORED_IMAGE_KINDS) {
    const value = storedImageUrl(kind, ID, JPEG);
    assert.match(value, URL_PATTERN);
    assert.doesNotMatch(value, /\/thumbnail\?|\/file\/d\/|\/uc\?|\/open\?|drive\.google\.com/);
  }
});

test("publicImageValue converts raster base64 only, everything else is unchanged", () => {
  assert.equal(publicImageValue(PNG, "news", ID), storedImageUrl("news", ID, PNG));
  for (const value of [SVG, DRIVE, "/images/feedback-thumbs/img1.jpg", "/uploads/x.png", "https://example.com/a.jpg", "", undefined, null]) {
    assert.equal(publicImageValue(value, "news", ID), value);
  }
  assert.equal(publicImageValue(PNG, "news", undefined), PNG, "no id → unchanged");
});

test("parseStoredImageUrl reads our URLs back, relative or absolute, with or without ?v", () => {
  const version = storedImageVersion(PNG);
  const expected = { kind: "testimonial", id: ID, version };
  assert.deepEqual(parseStoredImageUrl(`/api/images/testimonial/${ID}?v=${version}`), expected);
  assert.deepEqual(parseStoredImageUrl(`https://9antra.tn/api/images/testimonial/${ID}?v=${version}`), expected);
  assert.deepEqual(parseStoredImageUrl(`http://localhost:5000/api/images/testimonial/${ID}?v=${version}`), expected);
  assert.deepEqual(parseStoredImageUrl(`//9antra.tn/api/images/testimonial/${ID}?v=${version}`), expected);
  assert.deepEqual(parseStoredImageUrl(`  /api/images/testimonial/${ID.toUpperCase()}?v=${version}  `), expected);
  assert.deepEqual(parseStoredImageUrl(`/api/images/testimonial/${ID}?x=1&v=${version}#top`), expected);
  assert.deepEqual(parseStoredImageUrl(`/api/images/testimonial/${ID}?v=${version}&x=1`), expected);
  assert.deepEqual(parseStoredImageUrl(`/api/images/event-feedback/${ID}`), { kind: "event-feedback", id: ID, version: null });
  assert.deepEqual(parseStoredImageUrl(`/api/images/action-video/${ID}/`), { kind: "action-video", id: ID, version: null });
  // Aller-retour pour chaque type.
  for (const kind of STORED_IMAGE_KINDS) {
    assert.deepEqual(parseStoredImageUrl(storedImageUrl(kind, OTHER_ID, JPEG)), { kind, id: OTHER_ID, version: storedImageVersion(JPEG) });
  }
});

test("parseStoredImageUrl refuses anything that is not one of our image URLs", () => {
  for (const value of [
    `/api/images/unknown/${ID}`,
    `/api/images/news/${ID.slice(1)}`,
    `/api/images/news/${ID}0`,
    `/api/images/news/zzzzzzzzzzzzzzzzzzzzzzzz`,
    `/api/images/news/${ID}/extra`,
    `/api/link-preview/image/news/${ID}`,
    `/api/drive-thumbnail/${ID}`,
    `/images/news/${ID}`,
    `ftp://9antra.tn/api/images/news/${ID}`,
    PNG,
    DRIVE,
    "",
    null,
    undefined,
  ]) {
    assert.equal(parseStoredImageUrl(value), null, String(value));
  }
});

test("Cache-Control: one year immutable only for the current version", () => {
  assert.equal(storedImageCacheControl("abc123def456", "abc123def456"), IMMUTABLE_CACHE_CONTROL);
  assert.equal(IMMUTABLE_CACHE_CONTROL, "public, max-age=31536000, immutable");
  for (const requested of [undefined, "", "000000000000", ["abc123def456"], "ABC123DEF456"]) {
    assert.equal(storedImageCacheControl(requested, "abc123def456"), SHORT_CACHE_CONTROL);
  }
  assert.equal(SHORT_CACHE_CONTROL, "public, max-age=300");
});

test("If-None-Match comparison (lists, weak prefix, wildcard)", () => {
  const etag = '"abc123def456"';
  assert.equal(etagMatches('"abc123def456"', etag), true);
  assert.equal(etagMatches('W/"abc123def456"', etag), true);
  assert.equal(etagMatches('"000", "abc123def456"', etag), true);
  assert.equal(etagMatches("*", etag), true);
  assert.equal(etagMatches('"000000000000"', etag), false);
  assert.equal(etagMatches("abc123def456", etag), false);
  assert.equal(etagMatches(undefined, etag), false);
  assert.equal(etagMatches("", etag), false);
});

test("public settings keep the exact shape, thumbnails become URLs", () => {
  const createdAt = new Date("2026-01-01T00:00:00Z");
  const updatedAt = new Date("2026-11-30T00:00:00Z");
  const settings = {
    _id: OTHER_ID,
    __v: 3,
    actionVideo: { url: "/uploads/testimonials/a.mp4", provider: "upload", driveUrl: "", thumbnail: JPEG },
    testimonialVideos: [
      { _id: ID, url: "https://drive.google.com/file/d/abc/preview", provider: "google_drive", driveUrl: "x", thumbnail: PNG, category: "pfe" },
      { _id: "6a9a79d2a6004008b020c92b", url: "u", provider: "google_drive", driveUrl: "", thumbnail: DRIVE, category: "formation" },
      { _id: "6a9a79d2a6004008b020c92c", url: "u", provider: "upload", driveUrl: "", thumbnail: "", category: "summer-camp" },
    ],
    communityAvatars: [{ name: "a", url: "b" }],
    ceremonyEnabled: false,
    createdAt,
    updatedAt,
  };
  const snapshot = structuredClone(settings);
  const result = publicSettings(settings);

  assert.deepEqual(Object.keys(result), Object.keys(settingsPayload(settings)));
  assert.deepEqual(Object.keys(result), ["_id", "actionVideo", "testimonialVideos", "communityAvatars", "ceremonyEnabled", "createdAt", "updatedAt"]);
  assert.equal(result.actionVideo.thumbnail, storedImageUrl("action-video", OTHER_ID, JPEG));
  assert.equal(result.actionVideo.url, settings.actionVideo.url);
  assert.equal(result.testimonialVideos[0].thumbnail, storedImageUrl("testimonial", ID, PNG));
  assert.deepEqual({ ...result.testimonialVideos[0], thumbnail: PNG }, settings.testimonialVideos[0]);
  assert.equal(result.testimonialVideos[1].thumbnail, DRIVE);
  assert.equal(result.testimonialVideos[2].thumbnail, "");
  assert.equal(result.communityAvatars, settings.communityAvatars);
  assert.equal(result.ceremonyEnabled, false);
  assert.equal(result.createdAt, createdAt);
  assert.equal(result.updatedAt, updatedAt);
  assert.deepEqual(settings, snapshot, "input not mutated");
  assert.ok(JSON.stringify(result).length < 2000, "no base64 left");
});

test("public news, ceremony, screenshot and event feedback: only the image field changes", () => {
  const cases = [
    [publicNews, "image", "news"],
    [publicCeremonyProject, "coverImage", "ceremony"],
    [publicTestimonialScreenshot, "imageUrl", "screenshot"],
    [publicEventFeedback, "image", "event-feedback"],
  ];
  for (const [transform, field, kind] of cases) {
    const doc = { _id: ID, title: "Titre", nested: { a: 1 }, [field]: PNG };
    const result = transform(doc);
    assert.equal(result[field], storedImageUrl(kind, ID, PNG), kind);
    assert.deepEqual({ ...result, [field]: PNG }, doc, kind);
    assert.equal(doc[field], PNG, "input not mutated");
    assert.equal(transform({ _id: ID, [field]: "/images/x.jpg" })[field], "/images/x.jpg");
    assert.equal(transform({ _id: ID, [field]: SVG })[field], SVG, "svg stays inline");
  }
  // Gagnant des archives chargé sans coverImage : aucun champ ajouté.
  const winner = { _id: ID, title: "Projet" };
  assert.deepEqual(Object.keys(publicCeremonyProject(winner)), ["_id", "title"]);
  assert.equal(publicNews(null), null);
});

test("write guard: values that are not our image URLs are kept as they are", async () => {
  const loadImage = () => assert.fail("loader must not be called");
  for (const value of [PNG, DRIVE, "", "/images/news-thumbs/a.jpg", "https://example.com/api/image.png", undefined, null, 3]) {
    assert.equal(await resolveImageInput(value, { kind: "news", id: ID, current: JPEG, loadImage }), value);
  }
});

test("write guard: same entity keeps the stored value, even with a stale or absolute URL", async () => {
  const loadImage = () => assert.fail("loader must not be called");
  for (const url of [
    storedImageUrl("news", ID, JPEG),
    `/api/images/news/${ID}?v=000000000000`,
    `https://9antra.tn/api/images/news/${ID.toUpperCase()}?v=1`,
    `http://localhost:5000/api/images/news/${ID}`,
  ]) {
    assert.equal(await resolveImageInput(url, { kind: "news", id: ID, current: JPEG, loadImage }), JPEG, url);
  }
  // ObjectId (toString) accepté comme identifiant.
  assert.equal(await resolveImageInput(storedImageUrl("testimonial", ID, PNG), {
    kind: "testimonial", id: { toString: () => ID }, current: PNG, loadImage,
  }), PNG);
});

test("write guard: another entity's URL is replaced by that entity's stored image", async () => {
  const calls = [];
  const loadImage = async (kind, id) => {
    calls.push([kind, id]);
    return PNG;
  };
  assert.equal(await resolveImageInput(storedImageUrl("news", OTHER_ID, PNG), { kind: "news", id: ID, current: JPEG, loadImage }), PNG);
  // Création (pas d'identifiant) : copie de l'image désignée.
  assert.equal(await resolveImageInput(`https://9antra.tn/api/images/testimonial/${OTHER_ID}?v=1`, { kind: "testimonial", loadImage }), PNG);
  // Autre type de contenu : copie aussi.
  assert.equal(await resolveImageInput(storedImageUrl("ceremony", ID, PNG), { kind: "news", id: ID, current: JPEG, loadImage }), PNG);
  assert.deepEqual(calls, [["news", OTHER_ID], ["testimonial", OTHER_ID], ["ceremony", ID]]);
});

test("write guard: unknown or non-image targets are refused with a 400", async () => {
  for (const stored of [null, undefined, "", SVG, DRIVE, "/images/x.jpg"]) {
    await assert.rejects(
      resolveImageInput(storedImageUrl("news", OTHER_ID, PNG), { kind: "news", id: ID, current: JPEG, loadImage: async () => stored }),
      (error) => error.statusCode === 400 && error.message === STORED_IMAGE_NOT_FOUND,
      String(stored),
    );
  }
  // Adresse /api/images illisible : refusée sans lecture en base.
  for (const url of [`/api/images/unknown/${ID}`, "/api/images/news/123", "https://9antra.tn/api/images", `/api/images/news/${ID}/extra`]) {
    await assert.rejects(
      resolveImageInput(url, { kind: "news", id: ID, current: JPEG, loadImage: () => assert.fail("no lookup") }),
      (error) => error.statusCode === 400,
      url,
    );
  }
  assert.match(STORED_IMAGE_NOT_FOUND, /Image introuvable/);
});
