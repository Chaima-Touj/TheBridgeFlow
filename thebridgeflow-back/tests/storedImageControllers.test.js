/* Réponses publiques et garde-fou des écritures, avec des modèles Mongoose
   simulés (t.mock.method) : aucune connexion à MongoDB. */
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import News from "../models/news.model.js";
import CeremonyProject from "../models/ceremonyProject.model.js";
import CeremonySettings from "../models/ceremonySettings.model.js";
import SiteSettings from "../models/siteSettings.model.js";
import TestimonialScreenshot from "../models/testimonialScreenshot.model.js";
import EventFeedback from "../models/eventFeedback.model.js";
import Event from "../models/event.model.js";
import Formation from "../models/formation.model.js";
import Offer from "../models/offers.model.js";
import { forgetStoredImage, loadStoredImage, loadStoredImageValue } from "../services/storedImage.service.js";
import {
  getAdminSettings, getSettings, updateSettings, updateTestimonialVideo,
} from "../controllers/siteSettings.controller.js";
import { createNews, getAllNews, getNewsById, updateNews } from "../controllers/news.controller.js";
import {
  getCeremonyArchiveEdition, getCeremonyArchives, getLeaderboard, getProject, getProjects,
} from "../controllers/ceremony.controller.js";
import { getPublishedEventFeedbacks } from "../controllers/events.controller.js";
import { getAllTestimonialScreenshots } from "../controllers/testimonialScreenshot.controller.js";
import { getFormationById, getFormationBySlug } from "../controllers/formation.controller.js";
import { getOffer } from "../controllers/offers.controller.js";
import { STORED_IMAGE_NOT_FOUND, storedImageUrl, storedImageVersion } from "../utils/storedImage.js";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/";
const SVG = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=";
const DRIVE = "https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOp&sz=w1000";
const newId = () => new mongoose.Types.ObjectId().toString();

// Requête Mongoose simulée : chaînable et « thenable » comme une vraie Query.
function query(result, calls = {}) {
  const chain = {
    select(value) { (calls.select ||= []).push(value); return chain; },
    populate() { return chain; },
    sort() { return chain; },
    limit(value) { calls.limit = value; return chain; },
    lean() { calls.lean = true; return chain; },
    then(resolve, reject) {
      return Promise.resolve(typeof result === "function" ? result() : result).then(resolve, reject);
    },
  };
  return chain;
}

// Appelle un contrôleur asyncHandler et attend sa réponse (ou son erreur).
function call(handler, req = {}) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = JSON.parse(JSON.stringify(body)); resolve(this); return this; },
    };
    handler({ params: {}, query: {}, body: {}, ...req }, res, (error) => (error ? reject(error) : resolve(res)));
  });
}

/* ── Service : lectures avec les filtres publics ───────────────────────────── */

test("testimonial thumbnails are read with a positional projection only", async (t) => {
  const id = newId();
  const calls = [];
  t.mock.method(SiteSettings, "findOne", (...args) => {
    calls.push(args);
    return query({ _id: newId(), testimonialVideos: [{ _id: id, thumbnail: PNG }] });
  });
  assert.equal(await loadStoredImageValue("testimonial", id), PNG);
  assert.deepEqual(calls, [[{ "testimonialVideos._id": id }, { "testimonialVideos.$": 1 }]]);
});

test("each kind mirrors the filter of its public list", async (t) => {
  const id = newId();
  const seen = {};
  t.mock.method(News, "findOne", (filter) => {
    seen.news = filter;
    return query({ image: PNG }, (seen.newsCalls = {}));
  });
  t.mock.method(CeremonyProject, "findOne", (filter) => {
    seen.ceremony = filter;
    return query({ coverImage: PNG });
  });
  t.mock.method(TestimonialScreenshot, "findById", (value) => {
    seen.screenshot = value;
    return query({ imageUrl: PNG });
  });
  t.mock.method(SiteSettings, "findOne", (filter) => {
    seen.actionVideo = filter;
    return query({ actionVideo: { thumbnail: JPEG } }, (seen.actionVideoCalls = {}));
  });
  let eventPublished = false;
  t.mock.method(EventFeedback, "findOne", (filter) => {
    seen.feedback = filter;
    return query({ image: PNG, event: "evt" });
  });
  t.mock.method(Event, "exists", (filter) => {
    seen.event = filter;
    return Promise.resolve(eventPublished ? { _id: "evt" } : null);
  });

  assert.equal(await loadStoredImageValue("news", id), PNG);
  assert.deepEqual(seen.news, { _id: id, $or: [{ status: "published" }, { status: { $exists: false } }] });
  assert.deepEqual(seen.newsCalls.select, ["image"]);

  assert.equal(await loadStoredImageValue("ceremony", id), PNG);
  assert.deepEqual(seen.ceremony, { _id: id, status: "approuvé" }, "approved, any edition");

  assert.equal(await loadStoredImageValue("screenshot", id), PNG);
  assert.equal(seen.screenshot, id);

  assert.equal(await loadStoredImageValue("action-video", id), JPEG);
  assert.deepEqual(seen.actionVideo, { _id: id });
  assert.deepEqual(seen.actionVideoCalls.select, ["actionVideo.thumbnail"]);

  assert.equal(await loadStoredImageValue("event-feedback", id), null, "event not published");
  assert.deepEqual(seen.feedback, { _id: id, isPublished: true });
  assert.deepEqual(seen.event, { _id: "evt", status: "published" });
  eventPublished = true;
  assert.equal(await loadStoredImageValue("event-feedback", id), PNG);
});

test("decoded images are cached, shared by simultaneous requests and forgotten after a write", async (t) => {
  const id = newId();
  let reads = 0;
  let stored = PNG;
  t.mock.method(News, "findOne", () => {
    reads += 1;
    return query(() => ({ image: stored }));
  });

  const [first, second] = await Promise.all([loadStoredImage("news", id), loadStoredImage("news", id)]);
  assert.equal(reads, 1, "one database read for simultaneous requests");
  assert.equal(first, second);
  assert.equal(first.contentType, "image/png");
  assert.equal(first.version, storedImageVersion(PNG));
  assert.ok(Buffer.isBuffer(first.buffer) && first.buffer.length > 0);

  await loadStoredImage("news", id);
  assert.equal(reads, 1, "served from memory");

  stored = JPEG;
  forgetStoredImage("news", id);
  const updated = await loadStoredImage("news", id);
  assert.equal(reads, 2);
  assert.equal(updated.contentType, "image/jpeg");
  assert.equal(updated.version, storedImageVersion(JPEG));
});

test("svg, links and invalid requests are never served", async (t) => {
  const id = newId();
  let reads = 0;
  t.mock.method(CeremonyProject, "findOne", () => {
    reads += 1;
    return query({ coverImage: SVG });
  });
  assert.equal(await loadStoredImage("ceremony", id), null);
  assert.equal(reads, 1);
  for (const [kind, value] of [["formation", id], ["event", id], ["news", "abc"], ["news", `${id}0`], ["__proto__", id]]) {
    assert.equal(await loadStoredImage(kind, value), null);
    assert.equal(await loadStoredImageValue(kind, value), null);
  }
  assert.equal(reads, 1, "no database read for invalid requests");
});

/* ── GET/PATCH /api/settings ───────────────────────────────────────────────── */

test("settings: slim cached public response, full admin response, slim PATCH answer", async (t) => {
  const settings = new SiteSettings({
    actionVideo: { url: "/uploads/testimonials/a.mp4", provider: "upload", thumbnail: JPEG },
    testimonialVideos: [
      { url: "https://drive.google.com/file/d/abc/preview", driveUrl: "https://drive.google.com/file/d/abc/view", thumbnail: PNG, category: "pfe" },
      { url: "https://drive.google.com/file/d/def/preview", thumbnail: DRIVE, category: "formation" },
    ],
  });
  // Document déjà enregistré : dates posées comme par les timestamps Mongoose.
  settings.set({ createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-11-30T00:00:00Z") });
  t.mock.method(settings, "save", async function save() { return this; });
  let documentReads = 0;
  t.mock.method(SiteSettings, "findOne", (filter, projection) => {
    if (!filter) {
      documentReads += 1;
      return Promise.resolve(settings);
    }
    // Lecture d'une miniature par le garde-fou (projection positionnelle).
    const item = settings.testimonialVideos.id(filter["testimonialVideos._id"]);
    assert.deepEqual(projection, { "testimonialVideos.$": 1 });
    return query(item ? { testimonialVideos: [item.toObject()] } : null);
  });
  const [first, second] = settings.testimonialVideos;
  const settingsId = settings._id.toString();

  const publicResponse = await call(getSettings);
  assert.deepEqual(Object.keys(publicResponse.body), ["_id", "actionVideo", "testimonialVideos", "communityAvatars", "ceremonyEnabled", "createdAt", "updatedAt"]);
  assert.equal(publicResponse.body.testimonialVideos[0].thumbnail, storedImageUrl("testimonial", first._id, PNG));
  assert.equal(publicResponse.body.testimonialVideos[0].category, "pfe");
  assert.equal(publicResponse.body.testimonialVideos[0]._id, first._id.toString());
  assert.equal(publicResponse.body.testimonialVideos[1].thumbnail, DRIVE);
  assert.equal(publicResponse.body.actionVideo.thumbnail, storedImageUrl("action-video", settingsId, JPEG));
  assert.equal(publicResponse.body.actionVideo.provider, "upload");
  assert.equal(publicResponse.body.ceremonyEnabled, true);
  assert.equal(JSON.stringify(publicResponse.body).includes("base64"), false);

  await call(getSettings);
  assert.equal(documentReads, 1, "public response kept in memory");

  const adminResponse = await call(getAdminSettings);
  assert.equal(adminResponse.body.testimonialVideos[0].thumbnail, PNG);
  assert.equal(adminResponse.body.actionVideo.thumbnail, JPEG);
  assert.deepEqual(Object.keys(adminResponse.body), Object.keys(publicResponse.body));
  assert.equal(documentReads, 2);

  const patchResponse = await call(updateSettings, { body: { ceremonyEnabled: false } });
  assert.equal(patchResponse.body.ceremonyEnabled, false);
  assert.equal(patchResponse.body.testimonialVideos[0].thumbnail, storedImageUrl("testimonial", first._id, PNG));
  assert.equal(JSON.stringify(patchResponse.body).includes("base64"), false, "PATCH answers with the slim shape");

  const afterWrite = await call(getSettings);
  assert.equal(afterWrite.body.ceremonyEnabled, false, "cache cleared by the write");

  // Le formulaire renvoie l'adresse publique de la même miniature : inchangée.
  const sameItem = await call(updateTestimonialVideo, {
    params: { id: first._id.toString() },
    body: { thumbnail: `https://9antra.tn${publicResponse.body.testimonialVideos[0].thumbnail}`, category: "pfe" },
  });
  assert.equal(sameItem.body.thumbnail, PNG);
  assert.equal(first.thumbnail, PNG);

  // Adresse d'un autre témoignage : sa miniature est copiée, jamais l'adresse.
  await call(updateTestimonialVideo, {
    params: { id: second._id.toString() },
    body: { thumbnail: publicResponse.body.testimonialVideos[0].thumbnail },
  });
  assert.equal(second.thumbnail, PNG);

  // Adresse inconnue : 400, rien n'est modifié.
  await assert.rejects(
    call(updateTestimonialVideo, { params: { id: second._id.toString() }, body: { thumbnail: `/api/images/testimonial/${newId()}?v=1` } }),
    (error) => error.statusCode === 400 && error.message === STORED_IMAGE_NOT_FOUND,
  );
  assert.equal(second.thumbnail, PNG);

  // Miniature de la vidéo de la landing renvoyée telle quelle : inchangée.
  await call(updateSettings, { body: { actionVideo: { thumbnail: publicResponse.body.actionVideo.thumbnail } } });
  assert.equal(settings.actionVideo.thumbnail, JPEG);
});

/* ── Actualités ────────────────────────────────────────────────────────────── */

test("news: public list and article return image URLs with the same shape", async (t) => {
  const withImage = new News({ title: "A", excerpt: "a", category: "c", image: PNG, status: "published" });
  const staticImage = new News({ title: "B", excerpt: "b", category: "c", image: "/images/news-thumbs/b.jpg" });
  const listCalls = {};
  t.mock.method(News, "find", () => query([withImage, staticImage], listCalls));
  t.mock.method(News, "findOne", () => query(withImage));

  const list = await call(getAllNews, { query: { limit: "3" } });
  assert.equal(listCalls.limit, 3);
  assert.equal(list.body[0].image, storedImageUrl("news", withImage._id, PNG));
  assert.equal(list.body[1].image, "/images/news-thumbs/b.jpg");
  assert.deepEqual(list.body[0].faq, [], "schema defaults kept");
  assert.equal(list.body[0].content, "");
  assert.deepEqual(Object.keys(list.body[0]).sort(), Object.keys(JSON.parse(JSON.stringify(withImage))).sort());

  const article = await call(getNewsById, { params: { id: withImage._id.toString() } });
  assert.equal(article.body.image, storedImageUrl("news", withImage._id, PNG));
  assert.equal(article.body.title, "A");
});

test("news: writes never store an /api/images URL", async (t) => {
  const article = new News({ title: "A", excerpt: "a", category: "c", image: PNG, status: "published" });
  t.mock.method(article, "save", async function save() { return this; });
  t.mock.method(News, "findById", () => Promise.resolve(article));
  const otherId = newId();
  t.mock.method(News, "findOne", (filter) => query(String(filter._id) === otherId ? { image: JPEG } : null));
  const created = [];
  t.mock.method(News, "create", async (payload) => {
    created.push(payload);
    return payload;
  });

  // Même article : image enregistrée conservée.
  const updated = await call(updateNews, {
    params: { id: article._id.toString() },
    body: { image: storedImageUrl("news", article._id, PNG) },
  });
  assert.equal(updated.body.image, PNG);

  // Duplication d'un autre article : son image est copiée.
  const base = { title: "Copie", excerpt: "e", category: "c", status: "draft" };
  const copy = await call(createNews, { body: { ...base, image: `https://9antra.tn/api/images/news/${otherId}?v=1` } });
  assert.equal(copy.statusCode, 201);
  assert.equal(created[0].image, JPEG);

  await assert.rejects(
    call(createNews, { body: { ...base, image: `/api/images/news/${newId()}` } }),
    (error) => error.statusCode === 400,
  );
  assert.equal(created.length, 1);
});

/* ── Cérémonie, avis d'événements, captures ────────────────────────────────── */

test("ceremony: public lists convert coverImage, archives never load it", async (t) => {
  const project = { _id: newId(), title: "P", coverImage: PNG, voteCount: 4, studentId: { name: "S" } };
  const plain = { _id: newId(), title: "Q", coverImage: "", voteCount: 1, studentId: { name: "T" } };
  t.mock.method(CeremonySettings, "findOne", () => Promise.resolve({ edition: 2026 }));
  t.mock.method(CeremonyProject, "distinct", () => Promise.resolve([2024, 2025]));
  const findCalls = [];
  t.mock.method(CeremonyProject, "find", (filter) => {
    const calls = { filter };
    findCalls.push(calls);
    // Projection « -coverImage » appliquée comme le ferait MongoDB.
    const withoutCover = ({ coverImage: _cover, ...rest }) => rest;
    return query(() => (calls.select?.includes("-coverImage") ? [project, plain].map(withoutCover) : [project, plain]), calls);
  });
  t.mock.method(CeremonyProject, "findOne", () => query(project));
  const url = storedImageUrl("ceremony", project._id, PNG);

  for (const handler of [getProjects, getLeaderboard]) {
    const response = await call(handler);
    assert.equal(response.body.projects[0].coverImage, url);
    assert.equal(response.body.projects[1].coverImage, "");
    assert.equal(response.body.projects[0].voteCount, 4);
  }
  assert.equal((await call(getProject, { params: { id: project._id } })).body.coverImage, url);
  const edition = await call(getCeremonyArchiveEdition, { params: { edition: "2025" } });
  assert.equal(edition.body.edition, 2025);
  assert.equal(edition.body.projects[0].coverImage, url);

  findCalls.length = 0;
  const archives = await call(getCeremonyArchives);
  assert.equal(findCalls.length, 2);
  for (const calls of findCalls) assert.deepEqual(calls.select, ["-coverImage"]);
  assert.deepEqual(archives.body.editions.map((item) => item.edition), [2025, 2024]);
  assert.deepEqual(Object.keys(archives.body.editions[0]), ["edition", "projectCount", "winner", "totalVotes"]);
  assert.equal(archives.body.editions[0].winner.title, "P");
  assert.equal("coverImage" in archives.body.editions[0].winner, false);
  assert.equal(archives.body.editions[0].totalVotes, 5);
});

test("event feedbacks and testimonial screenshots: public images become URLs", async (t) => {
  const eventId = newId();
  const feedback = { _id: newId(), firstName: "A", lastName: "B", comment: "c", rating: 5, image: JPEG };
  t.mock.method(Event, "findOne", () => query({ _id: eventId }));
  const feedbackCalls = {};
  t.mock.method(EventFeedback, "find", () => query([feedback, { ...feedback, _id: newId(), image: "" }], feedbackCalls));
  const response = await call(getPublishedEventFeedbacks, { params: { id: eventId } });
  assert.equal(response.body.feedbacks[0].image, storedImageUrl("event-feedback", feedback._id, JPEG));
  assert.equal(response.body.feedbacks[1].image, "");
  assert.equal(response.body.feedbacks[0].comment, "c");

  const uploaded = new TestimonialScreenshot({ imageUrl: PNG, name: "n", order: 2 });
  const staticShot = new TestimonialScreenshot({ imageUrl: "/images/feedback-thumbs/img1.jpg" });
  t.mock.method(TestimonialScreenshot, "find", () => query([uploaded, staticShot]));
  const shots = await call(getAllTestimonialScreenshots);
  assert.equal(shots.body[0].imageUrl, storedImageUrl("screenshot", uploaded._id, PNG));
  assert.equal(shots.body[0].name, "n");
  assert.equal(shots.body[1].imageUrl, "/images/feedback-thumbs/img1.jpg");
  assert.equal(shots.body[1].order, 0, "schema defaults kept");
  assert.ok(shots.body[1].createdAt);
});

/* ── Compteurs de vues : jamais de updatedAt modifié par une lecture ────────── */

test("view counters do not touch updatedAt", async (t) => {
  const formation = new Formation({ title: "F", slug: "f" });
  t.mock.method(Formation, "findOne", () => query(formation));
  t.mock.method(Formation, "findById", () => query(formation));
  const formationUpdates = [];
  t.mock.method(Formation, "updateOne", (...args) => {
    formationUpdates.push(args);
    return Promise.resolve({ acknowledged: true });
  });
  await call(getFormationBySlug, { params: { slug: "f" } });
  await call(getFormationById, { params: { id: formation._id.toString() } });
  assert.equal(formationUpdates.length, 2);
  for (const [filter, update, options] of formationUpdates) {
    assert.deepEqual(filter, { _id: formation._id });
    assert.deepEqual(update, { $inc: { views: 1 } });
    assert.equal(options.timestamps, false);
  }

  const offer = { _id: newId(), title: "O" };
  t.mock.method(Offer, "findById", () => query(offer));
  const offerUpdates = [];
  t.mock.method(Offer, "updateOne", (...args) => {
    offerUpdates.push(args);
    return Promise.resolve({ acknowledged: true });
  });
  const response = await call(getOffer, { params: { id: offer._id } });
  assert.deepEqual(response.body, { offer });
  assert.deepEqual(offerUpdates, [[{ _id: offer._id }, { $inc: { views: 1 } }, { timestamps: false }]]);
});
