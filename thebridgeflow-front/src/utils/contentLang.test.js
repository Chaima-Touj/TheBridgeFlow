import test from "node:test";
import assert from "node:assert/strict";
import { contentLangProps, offerFieldLangProps } from "./contentLang.js";

test("French database text is marked only outside the French UI", () => {
  assert.deepEqual(contentLangProps("fr"), {});
  assert.deepEqual(contentLangProps("fr-FR"), {});
  assert.deepEqual(contentLangProps("en"), { lang: "fr", dir: "ltr" });
  assert.deepEqual(contentLangProps("ar"), { lang: "fr", dir: "ltr" });
  assert.deepEqual(contentLangProps(undefined), {});
});

test("offer fields: language given only for the fallback text", () => {
  const offer = {
    title: "Titre FR",
    description: "Raw text",
    translations: { fr: { title: "Titre FR", description: "Texte FR" }, en: { title: "EN title", description: "Raw text" } },
  };
  // Version traduite dans la langue de l'interface : rien à ajouter.
  assert.deepEqual(offerFieldLangProps(offer, "title", "fr"), {});
  assert.deepEqual(offerFieldLangProps({ ...offer, title: "EN title" }, "title", "en"), {});
  // Repli sur le texte français (interface arabe) ou anglais.
  assert.deepEqual(offerFieldLangProps(offer, "title", "ar"), { lang: "fr", dir: "ltr" });
  assert.deepEqual(offerFieldLangProps(offer, "description", "ar"), { lang: "en", dir: "ltr" });
  assert.deepEqual(offerFieldLangProps(offer, "description", "fr"), { lang: "en", dir: "ltr" });
  // Langue inconnue ou champ vide : rien.
  assert.deepEqual(offerFieldLangProps({ title: "Sans traductions" }, "title", "ar"), {});
  assert.deepEqual(offerFieldLangProps({ title: "" }, "title", "ar"), {});
  assert.deepEqual(offerFieldLangProps(null, "title", "ar"), {});
});
