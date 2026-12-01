import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import fr from "./locales/fr.json";

export const SUPPORTED_LANGS = ["fr", "en", "ar"];
const DEFAULT_LANG = "fr";
const STORAGE_KEY = "lang";

// Le français (langue par défaut et de repli) reste dans le bundle principal ;
// l'anglais et l'arabe sont des chunks séparés, téléchargés seulement par
// ceux qui les choisissent.
const loaders = {
  fr: () => Promise.resolve({ default: fr }),
  en: () => import("./locales/en.json"),
  ar: () => import("./locales/ar.json"),
};

// Backend i18next minimal (aucune dépendance) : charge le chunk de la langue
// demandée. Un import échoué (déploiement en cours, réseau) renvoie une
// erreur à i18next, qui réessaie puis affiche le français en repli.
const lazyLocales = {
  type: "backend",
  init() {},
  read(lng, ns, callback) {
    const load = loaders[lng];
    if (!load) {
      callback(null, {});
      return;
    }
    load().then(
      (mod) => (mod?.default ? callback(null, mod.default) : callback(new Error(`locale ${lng} indisponible`), null)),
      (err) => callback(err, null),
    );
  },
};

const isSupported = (lng) => SUPPORTED_LANGS.includes(lng);

// localStorage peut être bloqué (navigation privée, cookies désactivés) ou
// contenir une ancienne valeur : seule une langue proposée est retenue.
export function readStoredLang() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isSupported(stored) ? stored : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

export function storeLang(lng) {
  try {
    localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    // stockage indisponible : la langue reste valable pour cette visite
  }
}

// <html lang dir> suit toujours la langue affichée (lecteurs d'écran,
// césure, sélecteurs CSS [dir="rtl"]).
export function applyDocumentLang(lng) {
  const root = document.documentElement;
  root.lang = lng;
  root.dir = lng === "ar" ? "rtl" : "ltr";
}

const initialLang = readStoredLang();
applyDocumentLang(initialLang);
i18n.on("languageChanged", applyDocumentLang);

// Résolue quand les textes de la langue initiale sont chargés : main.jsx
// attend cette promesse avant le premier rendu (aucune clé brute affichée).
export const i18nReady = i18n
  .use(lazyLocales)
  .use(initReactI18next)
  .init({
    resources: { fr: { translation: fr } },
    partialBundledLanguages: true,
    lng: initialLang,
    fallbackLng: DEFAULT_LANG,
    supportedLngs: SUPPORTED_LANGS,
    interpolation: { escapeValue: false },
  });

export default i18n;
