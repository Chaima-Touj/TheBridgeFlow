import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { createHeadManager, truncateText, writeHeadTag, SEO_DESCRIPTION_MAX } from "../utils/seoMeta.js";

export { NOINDEX_FOLLOW } from "../utils/seoMeta.js";

// Pas de react-helmet (contrainte : aucune nouvelle dépendance) — manipulation
// directe du DOM. Les balises déjà présentes dans <head> (en-tête de la page
// inséré par le serveur, ou bloc par défaut d'index.html) sont réutilisées,
// jamais dupliquées : voir createHeadManager (utils/seoMeta.js).
const head = typeof document === "undefined" ? null : createHeadManager(document);

// Longueur standard SEO pour une meta description (~155 caractères avant
// troncature dans les résultats de recherche) ; coupe sur un mot entier.
export function truncateForSEO(text = "", max = SEO_DESCRIPTION_MAX) {
  return truncateText(text, max);
}

/**
 * Met à jour document.title + meta description/Open Graph/Twitter, URL
 * canonique et robots pour la page courante (un seul appel par page).
 * `title`/`description` undefined ou vide = pas de mise à jour (utile pour
 * attendre qu'une donnée asynchrone — formation, offre — soit chargée avant
 * d'écraser le titre servi avec la page).
 * - `image` : image de partage (chemin ou URL), sinon celle de l'en-tête
 *   servi pour cette adresse (image de la formation, de l'article…) ou
 *   /og-default.png ;
 * - `robots` : ex. NOINDEX_FOLLOW ; absent = celui de l'en-tête servi ;
 * - `canonicalPath` : chemin canonique si la page a plusieurs adresses.
 * L'en-tête servi par le serveur n'est gardé que pour l'adresse où il a été
 * calculé : après une navigation, la base redevient l'en-tête par défaut du
 * site et le JSON-LD de la page précédente est retiré. Quand la page est
 * quittée, tout revient à cette base.
 */
export function useDocumentMeta({ title, description, lang, image, robots, canonicalPath } = {}) {
  const { pathname } = useLocation();

  useEffect(() => {
    if (lang) {
      document.documentElement.lang = lang;
      const ogLocale = { fr: "fr_FR", en: "en_US", ar: "ar_TN" }[lang];
      if (ogLocale) writeHeadTag(document, ["meta", "property", "og:locale"], ogLocale);
    }

    head.apply({ title, description, image, robots, canonicalPath }, { origin: window.location.origin, pathname });
    // window.location : déjà la nouvelle adresse quand la page est quittée.
    return () => head.restore({ pathname: window.location.pathname });
  }, [title, description, lang, image, robots, canonicalPath, pathname]);
}
