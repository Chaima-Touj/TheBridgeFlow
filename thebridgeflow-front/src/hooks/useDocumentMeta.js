import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import {
  absoluteUrl, canonicalUrl, isNoindex, truncateText,
  DEFAULT_OG_IMAGE_PATH, SEO_DESCRIPTION_MAX,
} from "../utils/seoMeta.js";

export { NOINDEX_FOLLOW } from "../utils/seoMeta.js";

// Pas de react-helmet (contrainte : aucune nouvelle dépendance avant le
// déploiement du jour) — manipulation directe du DOM. Crée la balise
// <meta>/<link> si absente (index.html n'a pas toutes les balises og:*), la
// met à jour sinon ; `null` la retire.
function setHeadTag(tag, attr, key, value) {
  let el = document.head.querySelector(`${tag}[${attr}="${key}"]`);
  if (value === null || value === undefined) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement(tag);
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute(tag === "link" ? "href" : "content", value);
}

function readHeadTag(tag, attr, key) {
  const el = document.head.querySelector(`${tag}[${attr}="${key}"]`);
  return el ? el.getAttribute(tag === "link" ? "href" : "content") : null;
}

// Balises propres à chaque page : remises à leur valeur d'index.html quand la
// page est quittée, sinon le titre, le robots « noindex » ou l'URL canonique
// d'une page resteraient sur la suivante (SPA : pas de rechargement).
const PAGE_TAGS = {
  description:        ["meta", "name", "description"],
  ogTitle:            ["meta", "property", "og:title"],
  ogDescription:      ["meta", "property", "og:description"],
  ogUrl:              ["meta", "property", "og:url"],
  ogImage:            ["meta", "property", "og:image"],
  twitterCard:        ["meta", "name", "twitter:card"],
  twitterTitle:       ["meta", "name", "twitter:title"],
  twitterDescription: ["meta", "name", "twitter:description"],
  twitterImage:       ["meta", "name", "twitter:image"],
  robots:             ["meta", "name", "robots"],
  canonical:          ["link", "rel", "canonical"],
};

// Valeurs d'index.html, lues avant la première modification.
let initialHead = null;
function getInitialHead() {
  if (!initialHead) {
    initialHead = { title: document.title, tags: {} };
    for (const [name, spec] of Object.entries(PAGE_TAGS)) initialHead.tags[name] = readHeadTag(...spec);
  }
  return initialHead;
}

function restoreInitialHead() {
  const initial = getInitialHead();
  document.title = initial.title;
  for (const [name, spec] of Object.entries(PAGE_TAGS)) setHeadTag(...spec, initial.tags[name]);
}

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
 * d'écraser le titre générique d'index.html).
 * - `image` : image de partage (chemin ou URL), défaut /og-default.png ;
 * - `robots` : ex. NOINDEX_FOLLOW ; absent = pas de balise robots ;
 * - `canonicalPath` : chemin canonique si la page a plusieurs adresses.
 * Quand la page est quittée, tout revient aux valeurs d'index.html.
 */
export function useDocumentMeta({ title, description, lang, image, robots, canonicalPath } = {}) {
  const { pathname } = useLocation();

  useEffect(() => {
    getInitialHead();
    const origin = window.location.origin;

    if (lang) {
      document.documentElement.lang = lang;
      const ogLocale = { fr: "fr_FR", en: "en_US", ar: "ar_TN" }[lang];
      if (ogLocale) setHeadTag("meta", "property", "og:locale", ogLocale);
    }
    if (title) {
      document.title = title;
      setHeadTag(...PAGE_TAGS.ogTitle, title);
      setHeadTag(...PAGE_TAGS.twitterTitle, title);
    }
    const text = truncateText(description);
    if (text) {
      setHeadTag(...PAGE_TAGS.description, text);
      setHeadTag(...PAGE_TAGS.ogDescription, text);
      setHeadTag(...PAGE_TAGS.twitterDescription, text);
    }

    const shareImage = absoluteUrl(origin, image || DEFAULT_OG_IMAGE_PATH);
    setHeadTag(...PAGE_TAGS.ogImage, shareImage);
    setHeadTag(...PAGE_TAGS.twitterImage, shareImage);
    setHeadTag(...PAGE_TAGS.twitterCard, "summary_large_image");

    if (robots) setHeadTag(...PAGE_TAGS.robots, robots);
    // Page non indexée : pas d'URL canonique (signal contradictoire) ni
    // d'og:url (l'adresse peut contenir un jeton, ex. /reset-password/:token).
    if (!isNoindex(robots)) {
      const url = canonicalUrl(origin, canonicalPath || pathname);
      setHeadTag(...PAGE_TAGS.canonical, url);
      setHeadTag(...PAGE_TAGS.ogUrl, url);
    }

    return restoreInitialHead;
  }, [title, description, lang, image, robots, canonicalPath, pathname]);
}
