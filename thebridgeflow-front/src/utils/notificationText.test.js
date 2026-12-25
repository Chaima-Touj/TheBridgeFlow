import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import i18next from "i18next";
import {
  formatNotificationTime, localizeNotification, matchTemplate, notificationCategory,
  notificationLocale, notificationMatches, resolveNotification,
} from "./notificationText.js";

const load = (lang) => JSON.parse(fs.readFileSync(new URL(`../i18n/locales/${lang}.json`, import.meta.url), "utf8"));
const resources = Object.fromEntries(["fr", "en", "ar"].map((lang) => [lang, { translation: load(lang) }]));

async function translator(lang) {
  const instance = i18next.createInstance();
  await instance.init({ resources, lng: lang, fallbackLng: "fr", interpolation: { escapeValue: false } });
  return instance.t.bind(instance);
}

const tr = { fr: await translator("fr"), en: await translator("en"), ar: await translator("ar") };
const show = (n, lang) => localizeNotification(n, tr[lang], lang);

test("locale mapping follows the interface language", () => {
  assert.equal(notificationLocale("fr"), "fr-FR");
  assert.equal(notificationLocale("en-US"), "en-GB");
  assert.equal(notificationLocale("ar"), "ar-TN");
  assert.equal(notificationLocale(undefined), "fr-FR");
});

test("template matcher is anchored and keeps quotes inside values", () => {
  const compiled = { literals: ["", " a postulé à l'offre \"", "\"."], names: ["studentName", "offerTitle"] };
  assert.deepEqual(matchTemplate("Sarra a postulé à l'offre \"Dev \"React\"\".", compiled), { studentName: "Sarra", offerTitle: "Dev \"React\"" });
  assert.equal(matchTemplate("x Sarra a postulé à l'offre \"Dev\". y", compiled), null);
  assert.equal(matchTemplate(null, compiled), null);
  // Entrée longue et répétitive : réponse immédiate (aucun retour arrière).
  const long = " a postulé à l'offre \"".repeat(20000);
  const started = Date.now();
  assert.equal(matchTemplate(long, compiled), null);
  assert.ok(Date.now() - started < 500);
});

test("new notifications (i18n key) are translated in the three languages", () => {
  const n = {
    title: "Nouvelle candidature",
    message: "Sarra Ben Ali a postulé à l'offre \"Développeur React\".",
    i18n: { key: "applicationNew", params: { studentName: "Sarra Ben Ali", offerTitle: "Développeur React" } },
  };
  assert.deepEqual(show(n, "fr"), { title: n.title, message: n.message });
  assert.deepEqual(show(n, "en"), { title: "New application", message: "Sarra Ben Ali applied for the offer \"Développeur React\"." });
  const ar = show(n, "ar");
  assert.equal(ar.title, "طلب جديد");
  assert.match(ar.message, /Sarra Ben Ali/);
  assert.match(ar.message, /«Développeur React»/);
});

test("scheduled PFE callback notifications translate program and localize the reminder time", () => {
  const n = {
    title: "Rappel étudiant à effectuer",
    message: "Rappeler Amel au sujet de sa demande Pack PFE / Summer Camp.",
    i18n: {
      key: "pfePackCallbackReminder",
      params: {
        studentName: "Amel Ben Ali",
        callbackAt: "2026-12-15T09:00:00.000Z",
        note: "Après les cours",
        program: "pfe-pack",
      },
    },
  };
  const callbackDate = new Date(n.i18n.params.callbackAt);
  const date = callbackDate.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", numberingSystem: "latn" });
  const time = callbackDate.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" });
  assert.deepEqual(show(n, "fr"), {
    title: "Rappel étudiant à effectuer",
    message: `Il est temps de rappeler Amel Ben Ali pour Pack PFE, le ${date} à ${time}. Note : Après les cours`,
  });
  const englishDate = callbackDate.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", numberingSystem: "latn" });
  const englishTime = callbackDate.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" });
  assert.deepEqual(show(n, "en"), {
    title: "Student callback due",
    message: `It’s time to call Amel Ben Ali about PFE Pack, at ${englishDate} ${englishTime}. Note: Après les cours`,
  });
  assert.match(show(n, "ar").message, /باقة مشروع التخرج/);
  assert.match(show(n, "ar").message, /ملاحظة: Après les cours/);
});

test("application status uses the raw status value", () => {
  const n = {
    title: "Mise à jour de candidature",
    message: "Bonne nouvelle ! Ta candidature pour \"Stage IA\" a été acceptée.",
    i18n: { key: "applicationStatus", params: { offerTitle: "Stage IA", status: "acceptée" } },
  };
  assert.deepEqual(show(n, "fr"), { title: n.title, message: n.message });
  assert.deepEqual(show(n, "en"), { title: "Application update", message: "Good news! Your application for \"Stage IA\" has been accepted." });
  const unknown = { ...n, i18n: { key: "applicationStatus", params: { offerTitle: "Stage IA", status: "autre" } } };
  assert.equal(show(unknown, "en").message, n.message);
});

test("legacy notifications: known French text is recognised, French stays unchanged", () => {
  const n = { title: "Nouvelle candidature", message: "Sarra a postulé à l'offre \"Data \"BI\"\"." };
  assert.deepEqual(show(n, "fr"), n);
  assert.deepEqual(show(n, "en"), { title: "New application", message: "Sarra applied for the offer \"Data \"BI\"\"." });
  assert.equal(show(n, "ar").title, "طلب جديد");

  const refused = { title: "Mise à jour de candidature", message: "Ta candidature pour \"Stage\" n'a pas été retenue cette fois." };
  assert.equal(show(refused, "en").message, "Your application for \"Stage\" was not selected this time.");
  assert.equal(resolveNotification(refused).params.status, "refusée");

  // Ancien titre d'une même notification.
  const oldTitle = { title: "Nouvelle demande de formation", message: "Ali a demandé l'inscription à la formation \"MERN\"." };
  assert.deepEqual(show(oldTitle, "en"), { title: "New enrollment request", message: "Ali requested enrollment in the training \"MERN\"." });

  // Même titre, deux modèles de message.
  const adminCancel = { title: "Participation annulée", message: "Ali a annulé sa participation à l'événement \"Meetup\"." };
  assert.equal(show(adminCancel, "en").message, "Ali cancelled their participation in the event \"Meetup\".");
  const selfCancel = { title: "Participation annulée", message: "Votre participation à l'événement \"Meetup\" a été annulée." };
  assert.equal(show(selfCancel, "en").message, "Your participation in the event \"Meetup\" has been cancelled.");

  const legacyEvent = { title: "Inscription à l'événement confirmée", message: "Votre inscription à \"Meetup\" est confirmée." };
  assert.deepEqual(show(legacyEvent, "en"), { title: "Event registration confirmed", message: "Your registration for \"Meetup\" is confirmed." });

  const winner = { title: "🏆 Vous avez gagné la Cérémonie !", message: "Félicitations, votre projet \"EcoTrack\" a remporté la Cérémonie 2026 !" };
  assert.deepEqual(show(winner, "en"), { title: "🏆 You won the Ceremony!", message: "Congratulations, your project \"EcoTrack\" won the 2026 Ceremony!" });
});

test("free text (chat message, contact form, custom interview note) is never translated", () => {
  const chat = { title: "Nouveau message de Sarra", message: "Bonjour, merci pour votre retour." };
  assert.deepEqual(show(chat, "en"), { title: "New message from Sarra", message: chat.message });
  const chatNew = { ...chat, i18n: { key: "messageNew", params: { senderName: "Sarra" } } };
  assert.deepEqual(show(chatNew, "ar"), { title: "رسالة جديدة من Sarra", message: chat.message });
  const contact = { title: "Nouveau message depuis le site", message: "Ali — Question sur le Pack PFE" };
  assert.deepEqual(show(contact, "en"), { title: "New message from the website", message: contact.message });
  const custom = {
    title: "Entretien proposé",
    message: "Merci de venir avec votre portfolio.",
    i18n: { key: "interviewProposed", params: { scheduledAt: "2026-12-15T13:30:00.000Z", mode: "présentiel", custom: true } },
  };
  assert.deepEqual(show(custom, "en"), { title: "Interview proposed", message: custom.message });
});

test("interview proposal: date from ISO for new notifications, parsed values for legacy ones", () => {
  const iso = "2026-12-15T13:30:00.000Z";
  const n = {
    title: "Entretien proposé",
    message: "Nous vous proposons un entretien le 15/12/2026 à 14:30 en en ligne. Merci de confirmer votre disponibilité.",
    i18n: { key: "interviewProposed", params: { scheduledAt: iso, mode: "en ligne" } },
  };
  const date = new Date(iso);
  const expectedDate = date.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", numberingSystem: "latn" });
  const expectedTime = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" });
  assert.equal(show(n, "en").message, `We are offering you an online interview on ${expectedDate} at ${expectedTime}. Please confirm your availability.`);
  assert.match(show(n, "ar").message, /عن بُعد/);
  assert.doesNotMatch(show(n, "ar").message, /[٠-٩]/);

  const legacy = { title: "Entretien proposé", message: "Nous vous proposons un entretien le 15/12/2026 à 14:30 en présentiel. Merci de confirmer votre disponibilité." };
  assert.deepEqual(show(legacy, "fr"), legacy);
  assert.equal(show(legacy, "en").message, "We are offering you an in-person interview on 15/12/2026 at 14:30. Please confirm your availability.");

  const withMeet = {
    title: "Entretien proposé",
    message: "Apportez votre CV.\n\nNous vous proposons un entretien le 1/2/2026 à 9:00 en en ligne. Merci de confirmer votre disponibilité.\n\nRejoindre Google Meet : https://meet.google.com/abc",
  };
  assert.equal(
    show(withMeet, "en").message,
    "Apportez votre CV.\n\nWe are offering you an online interview on 1/2/2026 at 9:00. Please confirm your availability.\n\nJoin Google Meet: https://meet.google.com/abc",
  );
});

test("interview status: actor, status value and fallbacks", () => {
  const legacyAdmin = { title: "Entretien annulé", message: "L'administration a annulé l'entretien pour l'offre \"Stage Data\"." };
  assert.deepEqual(show(legacyAdmin, "en"), { title: "Interview cancelled", message: "The administration cancelled the interview for the offer \"Stage Data\"." });
  const legacyStudent = { title: "Entretien confirmé", message: "Sarra Ben Ali a confirmé l'entretien pour l'offre \"Stage Data\"." };
  assert.equal(show(legacyStudent, "en").message, "Sarra Ben Ali confirmed the interview for the offer \"Stage Data\".");
  const anonymous = { title: "Entretien terminé", message: "L'étudiant a mis à jour l'entretien pour l'offre \"X\"." };
  assert.equal(show(anonymous, "en").message, "The student updated the interview for the offer \"X\".");

  const fresh = {
    title: "Entretien confirmé",
    message: "Sarra a confirmé l'entretien pour l'offre \"Stage Data\".",
    i18n: { key: "interviewStatus", params: { status: "confirmé", actor: "student", studentName: "Sarra", offerTitle: "Stage Data" } },
  };
  assert.deepEqual(show(fresh, "fr"), { title: fresh.title, message: fresh.message });
  assert.equal(show(fresh, "ar").title, "تم تأكيد المقابلة");
  const noOffer = { ...fresh, i18n: { key: "interviewStatus", params: { status: "annulé", actor: "admin" } } };
  assert.equal(show(noOffer, "en").message, "The administration cancelled the interview for the offer \"Internship\".");
});

test("unknown text and unknown keys are returned unchanged", () => {
  const unknown = { title: "Annonce spéciale", message: "Texte libre." };
  for (const lang of ["fr", "en", "ar"]) assert.deepEqual(show(unknown, lang), unknown);
  const futureKey = { title: "Titre", message: "Message", i18n: { key: "notYetKnown", params: {} } };
  assert.deepEqual(show(futureKey, "en"), { title: "Titre", message: "Message" });
  // Titre connu, message différent : seul le titre est traduit.
  const changed = { title: "Inscription confirmée", message: "Texte modifié." };
  assert.deepEqual(show(changed, "en"), { title: "Enrollment confirmed", message: "Texte modifié." });
  assert.deepEqual(localizeNotification(null, tr.en, "en"), { title: "", message: "" });
});

test("category replaces the old French keyword detection", () => {
  assert.equal(notificationCategory({ title: "Entretien proposé", message: "…" }), "interview");
  assert.equal(notificationCategory({ title: "x", message: "y", i18n: { key: "interviewStatus" } }), "interview");
  assert.equal(notificationCategory({ title: "Nouveau message de Ali", message: "…" }), "message");
  assert.equal(notificationCategory({ title: "Demande d'inscription acceptée", message: "Votre demande d'inscription à \"A\" a été acceptée." }), "award");
  assert.equal(notificationCategory({ title: "Nouvelle candidature", message: "A a postulé à l'offre \"B\"." }), "application");
  assert.equal(notificationCategory({ title: "Événement annulé", message: "L'événement \"A\" a été annulé." }), null);
  assert.equal(notificationCategory({ title: "Candidature spontanée", message: "" }), "application");
});

test("search matches the displayed text and the stored French text", () => {
  const n = { title: "Nouvelle candidature", message: "Ali a postulé à l'offre \"Data\"." };
  const localized = show(n, "en");
  assert.equal(notificationMatches(n, localized, "applied"), true);
  assert.equal(notificationMatches(n, localized, "postulé"), true);
  assert.equal(notificationMatches(n, localized, "zzz"), false);
  assert.equal(notificationMatches(n, localized, "  "), true);
});

test("relative time is translated", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  const ago = (ms) => new Date(now - ms).toISOString();
  assert.equal(formatNotificationTime(ago(10_000), tr.fr, "fr", { now }), "À l'instant");
  assert.equal(formatNotificationTime(ago(10_000), tr.en, "en", { now }), "Just now");
  assert.equal(formatNotificationTime(ago(5 * 60_000), tr.en, "en", { now }), "5 min ago");
  assert.equal(formatNotificationTime(ago(2 * 60_000), tr.ar, "ar", { now }), "منذ دقيقتين");
  assert.equal(formatNotificationTime(ago(3 * 3_600_000), tr.fr, "fr", { now }), "Il y a 3h");
  assert.equal(formatNotificationTime(ago(30 * 3_600_000), tr.fr, "fr", { now }), "Hier");
  assert.equal(formatNotificationTime(ago(30 * 3_600_000), tr.en, "en", { now }), "Yesterday");
  assert.equal(formatNotificationTime(ago(3 * 86_400_000), tr.en, "en", { now }), "3 days ago");
  assert.equal(formatNotificationTime(ago(3 * 86_400_000), tr.ar, "ar", { now }), "منذ 3 أيام");
  assert.equal(formatNotificationTime(ago(20 * 86_400_000), tr.en, "en", { now }), "14 November");
  assert.doesNotMatch(formatNotificationTime(ago(20 * 86_400_000), tr.ar, "ar", { now }), /[٠-٩]/);
  assert.equal(formatNotificationTime(null, tr.en, "en"), "");
  assert.equal(formatNotificationTime("not a date", tr.en, "en"), "");
});

test("admin inbox notifications name the student, or the number when unknown", () => {
  const known = {
    title: "Nouveau message d'un étudiant",
    message: "Amel Trabelsi vous a écrit.",
    link: "/dashboard/admin/whatsapp?tab=conversations&phone=21612345678",
    i18n: { key: "whatsappMessage", params: { name: "Amel Trabelsi", phone: "+216 12 345 678" } },
  };
  assert.deepEqual(show(known, "fr"), { title: known.title, message: known.message });
  assert.deepEqual(show(known, "en"), { title: "New message from a student", message: "Amel Trabelsi wrote to you." });
  assert.equal(show(known, "ar").title, "رسالة جديدة من طالب");
  assert.match(show(known, "ar").message, /Amel Trabelsi/);
  assert.equal(notificationCategory(known), "message");

  const unknown = {
    title: "Nouveau message d'un étudiant",
    message: "+216 54 185 084 vous a écrit.",
    i18n: { key: "whatsappMessage", params: { name: "  ", phone: "21654185084" } },
  };
  assert.equal(show(unknown, "fr").message, "+216 54 185 084 vous a écrit.");
  assert.equal(show(unknown, "en").message, "+216 54 185 084 wrote to you.");
  // Arabe : numéro isolé (LRI … PDI) pour garder « +216 » devant les chiffres.
  assert.match(show(unknown, "ar").message, /\u2066\+216 54 185 084\u2069/);

  // Sans nom ni numéro : le texte enregistré est conservé.
  const empty = { title: "T", message: "M", i18n: { key: "whatsappMessage", params: {} } };
  assert.equal(show(empty, "en").message, "M");
});
