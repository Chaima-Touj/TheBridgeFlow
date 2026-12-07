import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import i18next from "i18next";
import table from "./apiMessages.table.js";
import {
  compileTemplate, createApiMessageInterceptor, createApiMessageTranslator, hasTranslatableText,
  matchTemplate, normalizeApiLanguage, translateApiData,
} from "./apiMessages.js";

const load = (lang) => JSON.parse(fs.readFileSync(new URL(`../i18n/locales/${lang}.json`, import.meta.url), "utf8"));
const locales = { fr: load("fr"), en: load("en"), ar: load("ar") };
const resources = Object.fromEntries(Object.entries(locales).map(([lang, translation]) => [lang, { translation }]));
const instance = i18next.createInstance();
await instance.init({ resources, lng: "fr", fallbackLng: "fr", interpolation: { escapeValue: false } });
const tr = { fr: instance.getFixedT("fr"), en: instance.getFixedT("en"), ar: instance.getFixedT("ar") };

const translator = createApiMessageTranslator(table);
const show = (text, lang) => translator.translate(text, tr[lang], lang);
const get = (obj, path) => path.split(".").reduce((node, part) => (node == null ? undefined : node[part]), obj);
const placeholders = (s) => [...String(s).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(",");

test("every table entry exists in fr/en/ar, fr is the exact backend text", () => {
  const entries = [...Object.entries(table.exact).map(([fr, key]) => [key, fr]), ...table.templates];
  assert.ok(entries.length > 300, `table trop courte : ${entries.length}`);
  for (const [key, fr] of entries) {
    const full = `apiMessages.${key}`;
    assert.equal(get(locales.fr, full), fr, `fr ${full}`);
    for (const lang of ["en", "ar"]) {
      const value = get(locales[lang], full);
      assert.equal(typeof value, "string", `${lang} ${full} manquant`);
      assert.equal(placeholders(value), placeholders(fr), `${lang} ${full} placeholders`);
    }
    assert.match(get(locales.ar, full), /[؀-ۿ]/, `ar ${full} sans arabe`);
    assert.doesNotMatch(fr, /\{\{count\}\}/, "pas de {{count}} (pluriels i18next)");
  }
});

test("template matcher is anchored and keeps the parameter text", () => {
  const compiled = compileTemplate("Rôle invalide. Attendu : {{roles}}.");
  assert.deepEqual(compiled, { literals: ["Rôle invalide. Attendu : ", "."], names: ["roles"] });
  assert.deepEqual(matchTemplate(compiled, "Rôle invalide. Attendu : admin, étudiant."), { roles: "admin, étudiant" });
  assert.equal(matchTemplate(compiled, "Erreur. Rôle invalide. Attendu : admin."), null);
  assert.equal(matchTemplate(compiled, "Rôle invalide. Attendu : admin. Fin"), null);
  assert.equal(matchTemplate(compiled, "Rôle invalide. Attendu : ."), null, "paramètre vide refusé");
  const two = compileTemplate("Le champ {{field}} est requis et ne doit pas dépasser {{maxLength}} caractères.");
  assert.deepEqual(matchTemplate(two, "Le champ city est requis et ne doit pas dépasser 100 caractères."), { field: "city", maxLength: "100" });
});

test("template matching stays fast on adversarial input (no backtracking)", () => {
  const compiled = compileTemplate("A{{a}} et {{b}} et {{c}}Z");
  const evil = `A${" et ".repeat(50000)}`;
  const started = performance.now();
  for (let i = 0; i < 20; i += 1) matchTemplate(compiled, evil);
  assert.ok(performance.now() - started < 500);
  const longMessage = "x".repeat(5000);
  assert.equal(show(longMessage, "en"), null, "message trop long ignoré");
});

test("exact messages are translated in en and ar", () => {
  assert.equal(show("Offre non trouvée", "en"), "Offer not found");
  assert.equal(show("Offre non trouvée", "ar"), "العرض غير موجود");
  assert.equal(show("Trop de tentatives, réessayez dans 15 minutes.", "en"), "Too many attempts, try again in 15 minutes.");
  assert.equal(show("Identifiants invalides", "ar"), "بيانات الدخول غير صحيحة");
  assert.equal(show("Mot de passe modifié avec succès", "en"), "Password changed successfully");
  assert.equal(show("Offre non trouvée", "fr"), "Offre non trouvée", "fr : texte identique");
});

test("dynamic messages translate their parameters when known", () => {
  assert.equal(show("Le champ « titre principal » est obligatoire.", "en"), "The \"main title\" field is required.");
  assert.equal(show("Le champ « titre principal » est obligatoire.", "ar"), "الحقل « العنوان الرئيسي » إلزامي.");
  assert.equal(show("Le fichier dépasse la taille maximale autorisée (5 Mo).", "en"), "The file exceeds the maximum allowed size (5 MB).");
  assert.equal(show("Le fichier dépasse la taille maximale autorisée (1,5 Mo).", "ar"), "يتجاوز الملف الحجم الأقصى المسموح به (1,5 ميغابايت).");
  assert.equal(show("Le nom ne doit pas dépasser 120 caractères.", "en"), "The name must not exceed 120 characters.");
  assert.equal(
    show("Impossible de supprimer : 2 étudiant(s) inscrit(s) et 1 demande(s) d'inscription lié(s) à cette formation.", "en"),
    "Cannot delete: 2 enrolled student(s) and 1 enrollment request(s) linked to this training.",
  );
  assert.equal(
    show("Impossible de supprimer : 3 candidature(s), 1 entretien(s) lié(s) à ce compte.", "ar"),
    "تعذّر الحذف: 3 طلب ترشح، 1 مقابلة مرتبطة بهذا الحساب.",
  );
  assert.equal(show("Accès refusé. Rôle requis : admin", "en"), "Access denied. Required role: administrator");
  assert.equal(show("Limite de 30 messages atteinte pour cette conversation. Démarrez une nouvelle conversation pour continuer.", "en"),
    "Limit of 30 messages reached for this conversation. Start a new conversation to continue.");
  // Paramètre inconnu : conservé tel quel dans la phrase traduite.
  assert.equal(show("Identifiant invalide : offerId", "en"), "Invalid ID: offerId");
  assert.equal(show("Le champ « La question FAQ 2 » est obligatoire.", "en"), "The \"FAQ question 2\" field is required.");
  assert.equal(show("Échéance hors de la plage autorisée.", "ar"), "تاريخ الاستحقاق خارج النطاق المسموح به.");
});

test("Mongoose messages joined by ' ; ' are translated part by part", () => {
  assert.equal(show("Titre requis ; Nom requis", "en"), "Title is required; Name is required");
  assert.equal(show("Titre requis ; Texte inconnu", "en"), null, "un morceau inconnu : message inchangé");
});

test("unknown text and fragments alone are left unchanged", () => {
  assert.equal(show("Un message que le backend n'envoie pas.", "en"), null);
  assert.equal(show("image", "en"), null, "fragment seul non traduit");
  assert.equal(show("Taille 5 Mo", "en"), null, "gabarit fragment non utilisé seul");
  assert.equal(show("", "en"), null);
  assert.equal(show(undefined, "en"), null);
});

test("translateApiData keeps the original text and every other field", () => {
  const translate = (text) => show(text, "en");
  const data = { message: "Offre supprimée", id: "42", items: [1, 2] };
  const out = translateApiData(data, translate);
  assert.deepEqual(out, { message: "Offer deleted", messageFr: "Offre supprimée", id: "42", items: [1, 2] });
  assert.equal(data.message, "Offre supprimée", "objet d'origine non modifié");
  assert.equal(out.items, data.items);
  const unknown = { message: "Texte libre", total: 3 };
  assert.equal(translateApiData(unknown, translate), unknown, "rien de reconnu : même objet");
  const already = { message: "Offer deleted", messageFr: "Offre supprimée" };
  assert.equal(translateApiData(already, translate), already, "jamais traduit deux fois");
});

test("nested errors[] items are translated, other entries untouched", () => {
  const data = { message: "Les données envoyées sont invalides.", errors: [{ msg: "Titre requis", path: "title" }, { msg: "Libre" }, "brut"] };
  const out = translateApiData(data, (text) => show(text, "ar"));
  assert.equal(out.message, "البيانات المرسلة غير صالحة.");
  assert.deepEqual(out.errors[0], { msg: "العنوان مطلوب", msgFr: "Titre requis", path: "title" });
  assert.equal(out.errors[1], data.errors[1]);
  assert.equal(out.errors[2], "brut");
});

test("non-object payloads are never touched", () => {
  const translate = () => "X";
  const blob = new Blob(["{\"message\":\"Offre non trouvée\"}"], { type: "application/json" });
  const buffer = new ArrayBuffer(8);
  const list = [{ message: "Offre supprimée" }];
  for (const payload of [blob, buffer, list, "Offre non trouvée", null, undefined, 3]) {
    assert.equal(translateApiData(payload, translate), payload);
    assert.equal(hasTranslatableText(payload), false);
  }
});

function makeInterceptor(language, options = {}) {
  const calls = { load: 0 };
  const interceptor = createApiMessageInterceptor({
    getLanguage: () => language,
    getT: (lang) => tr[lang],
    loadTable: options.loadTable || (async () => { calls.load += 1; return { default: table }; }),
  });
  return { interceptor, calls };
}

test("interceptor: French responses are left as is and the table is not loaded", async () => {
  const { interceptor, calls } = makeInterceptor("fr");
  const data = { message: "Offre supprimée" };
  const response = await interceptor.onFulfilled({ data });
  assert.equal(response.data, data);
  assert.equal(calls.load, 0);
  assert.equal(normalizeApiLanguage("en-GB"), "en");
});

test("interceptor: success and error responses are translated in English", async () => {
  const { interceptor, calls } = makeInterceptor("en");
  const ok = await interceptor.onFulfilled({ data: { message: "Mot de passe réinitialisé avec succès." } });
  assert.deepEqual(ok.data, { message: "Password reset successfully.", messageFr: "Mot de passe réinitialisé avec succès." });
  const error = Object.assign(new Error("Request failed"), { response: { status: 404, data: { message: "Offre non trouvée" } } });
  await assert.rejects(interceptor.onRejected(error), (rejected) => rejected === error);
  assert.deepEqual(error.response.data, { message: "Offer not found", messageFr: "Offre non trouvée" });
  assert.equal(calls.load, 1, "table chargée une seule fois");
});

test("interceptor: list endpoints, blobs and network errors keep their data", async () => {
  const { interceptor, calls } = makeInterceptor("ar");
  const list = [{ _id: "1", message: "Offre supprimée" }];
  assert.equal((await interceptor.onFulfilled({ data: list })).data, list);
  const page = { data: list, total: 1 };
  assert.equal((await interceptor.onFulfilled({ data: page })).data, page);
  const blob = new Blob(["x"]);
  assert.equal((await interceptor.onFulfilled({ data: blob })).data, blob);
  const network = new Error("Network Error");
  await assert.rejects(interceptor.onRejected(network), (rejected) => rejected === network);
  assert.equal(calls.load, 0, "aucun message : table non chargée");
});

test("interceptor: a table loading failure keeps the French message", async () => {
  let attempts = 0;
  const { interceptor } = makeInterceptor("en", { loadTable: async () => { attempts += 1; throw new Error("chunk"); } });
  const data = { message: "Offre supprimée" };
  assert.equal((await interceptor.onFulfilled({ data })).data, data);
  await interceptor.onFulfilled({ data: { message: "Offre supprimée" } });
  assert.equal(attempts, 2, "nouvel essai après un échec");
});
