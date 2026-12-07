import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import Notification from "../models/notification.model.js";
import {
  NOTIFICATION_I18N_KEYS, isDefaultInterviewMessage, notificationI18n,
} from "../services/notification.service.js";

// Aucune connexion MongoDB : validation et sérialisation du schéma en mémoire,
// et analyse statique des fichiers qui créent des notifications.
const BACK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRONT_FR = path.resolve(BACK, "../thebridgeflow-front/src/i18n/locales/fr.json");

function sourceFiles() {
  const files = [];
  for (const dir of ["controllers", "services", "utils", "jobs", "socket", "middleware"]) {
    const abs = path.join(BACK, dir);
    if (!fs.existsSync(abs)) continue;
    (function walk(current) {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".js") && !entry.name.endsWith(".test.js")) files.push(full);
      }
    })(abs);
  }
  return files;
}

// Un « site de création » = un objet notification passé à notifyUser/notifyUsers/
// notifyAdmins (clé `notification: {` ou variable dédiée), un Notification.create({
// ou un Notification.insertMany(. Chacun doit porter i18n: notificationI18n("clé", …).
const SITE_PATTERN = /\bnotification:\s*\{|const\s+\w*[Nn]otification\s*=\s*\{|Notification\.create\(\s*\{|Notification\.insertMany\(/g;
const KEY_PATTERN = /i18n:\s*notificationI18n\(\s*"([A-Za-z]+)"/g;

function creationSites() {
  const result = [];
  for (const file of sourceFiles()) {
    if (file.endsWith(path.join("services", "notification.service.js"))) continue;
    const code = fs.readFileSync(file, "utf8");
    const sites = code.match(SITE_PATTERN) || [];
    const keys = [...code.matchAll(KEY_PATTERN)].map((match) => match[1]);
    if (sites.length || keys.length) result.push({ file: path.relative(BACK, file).replace(/\\/g, "/"), sites: sites.length, keys });
  }
  return result;
}

test("every notification creation path sets a known i18n key", () => {
  const sites = creationSites();
  const files = sites.map(({ file }) => file);
  for (const expected of [
    "controllers/applications.controller.js",
    "controllers/ceremony.controller.js",
    "controllers/enrollment.controller.js",
    "controllers/enrollmentRequest.controller.js",
    "controllers/eventParticipationRequests.controller.js",
    "controllers/events.controller.js",
    "controllers/interviews.controller.js",
    "controllers/messages.controller.js",
    "services/newsletter.service.js",
  ]) {
    assert.ok(files.includes(expected), `${expected} should create notifications`);
  }
  const used = new Set();
  for (const { file, sites: count, keys } of sites) {
    // insertMany reçoit des documents construits plus haut (une clé par document).
    assert.equal(keys.length, count, `${file}: ${count} notification(s) but ${keys.length} i18n key(s)`);
    for (const key of keys) {
      assert.ok(NOTIFICATION_I18N_KEYS.includes(key), `${file}: unknown key ${key}`);
      used.add(key);
    }
  }
  assert.deepEqual([...used].sort(), [...NOTIFICATION_I18N_KEYS].sort(), "every declared key is used");
});

test("every key exists in the front fr.json notifications.items", { skip: !fs.existsSync(FRONT_FR) && "front absent" }, () => {
  const items = JSON.parse(fs.readFileSync(FRONT_FR, "utf8"))?.notifications?.items || {};
  for (const key of NOTIFICATION_I18N_KEYS) {
    assert.ok(items[key] && typeof items[key] === "object", `notifications.items.${key} missing in fr.json`);
  }
});

test("notificationI18n keeps scalar params only and serialises dates", () => {
  const id = new mongoose.Types.ObjectId();
  assert.deepEqual(
    notificationI18n("interviewProposed", {
      scheduledAt: new Date("2026-12-15T13:30:00.000Z"),
      mode: "en ligne",
      missing: undefined,
      empty: null,
      invalid: new Date("nope"),
      id,
      count: 2,
      custom: true,
    }),
    {
      key: "interviewProposed",
      params: { scheduledAt: "2026-12-15T13:30:00.000Z", mode: "en ligne", id: String(id), count: 2, custom: true },
    },
  );
  assert.deepEqual(notificationI18n("messageNew", {}), { key: "messageNew" });
  assert.deepEqual(notificationI18n("messageNew"), { key: "messageNew" });
});

test("default interview message detection", () => {
  assert.equal(isDefaultInterviewMessage("Nous vous proposons un entretien le 15/12/2026 à 14:30 en en ligne. Merci de confirmer votre disponibilité."), true);
  assert.equal(isDefaultInterviewMessage("  Nous vous proposons un entretien le 1/2/2026 à 9:05 en présentiel. Merci de confirmer votre disponibilité.  "), true);
  assert.equal(isDefaultInterviewMessage("Nous vous proposons un entretien le 15/12/2026 à 14:30 en présentiel. Apportez votre CV."), false);
  assert.equal(isDefaultInterviewMessage("Merci de venir avec votre portfolio."), false);
  assert.equal(isDefaultInterviewMessage(undefined), false);
  assert.equal(isDefaultInterviewMessage("a".repeat(5000)), false);
});

test("schema: i18n is optional and returned with the notification", async () => {
  const userId = new mongoose.Types.ObjectId();
  const legacy = new Notification({ userId, title: "Nouvelle candidature", message: "A a postulé à l'offre \"B\"." });
  await legacy.validate();
  assert.equal("i18n" in legacy.toJSON(), false, "old documents stay unchanged");

  const fresh = new Notification({
    userId,
    title: "Nouvelle candidature",
    message: "A a postulé à l'offre \"B\".",
    i18n: notificationI18n("applicationNew", { studentName: "A", offerTitle: "B" }),
  });
  await fresh.validate();
  assert.deepEqual(fresh.toJSON().i18n, { key: "applicationNew", params: { studentName: "A", offerTitle: "B" } });

  const invalid = new Notification({ userId, title: "t", message: "m", i18n: { params: { a: 1 } } });
  await assert.rejects(invalid.validate(), (error) => Boolean(error?.errors?.["i18n.key"]), "key is required when i18n is set");
});
