import ReactGA from "react-ga4";
import api from "../services/api.js";
import { redactTrackedPath, trackedPageLocation } from "./trackedPath.js";

const MEASUREMENT_ID = "G-DEZPD1JYWB";

let initialized = false;

/**
 * Initialise GA4 (chargement de gtag.js), en production uniquement.
 * À n'appeler qu'après le consentement « accepted » (voir utils/consent.js,
 * App.jsx) : rien n'est envoyé à Google avant.
 */
export function initGA() {
  if (initialized) return;
  if (!import.meta.env.PROD) {
    console.log("[GA4] Skipped initialization (development mode)");
    return;
  }
  ReactGA.initialize(MEASUREMENT_ID, {
    gtagOptions: { send_page_view: false },
  });
  initialized = true;
}

/**
 * Envoie un événement "page_view" à GA4, seulement si GA4 a été initialisé
 * (consentement donné). Ne déclenche jamais l'initialisation elle-même.
 * Le chemin est masqué (jetons, email) avant tout envoi.
 * @param {string} path - Le chemin de la page (location.pathname)
 */
export function trackPageView(path) {
  if (!initialized) return;
  const safePath = redactTrackedPath(path);
  // GA4 bâtit ses rapports sur page_location, lu par défaut dans
  // document.location (jeton compris) : on le remplace par l'URL masquée.
  // « set » le garde aussi pour les événements automatiques de la page.
  const pageLocation = trackedPageLocation(window.location.origin, path, window.location.search);
  ReactGA.set({ page_location: pageLocation });
  ReactGA.send({ hitType: "pageview", page: safePath, location: pageLocation });
}

/**
 * Envoie une visite de page au serveur pour le tracking interne (top-pages admin).
 * Fonctionne en dev comme en prod. Silencieuse en cas d'échec.
 * Le chemin est masqué (jetons, email) avant l'envoi.
 * @param {string} path - Le chemin de la page (location.pathname)
 */
export function trackPageVisit(path) {
  const safePath = redactTrackedPath(path);
  api.post("/track/page-visit", { path: safePath })
    .catch(() => {}); // silencieux — ne doit jamais bloquer l'app
}
