import ReactGA from "react-ga4";
import api from "../services/api.js";
import { redactTrackedPath, trackedPageLocation } from "./trackedPath.js";

const MEASUREMENT_ID = "G-DEZPD1JYWB";

let initialized = false;

/**
 * Initialise GA4 uniquement en production.
 * Évite de polluer les statistiques avec les tests en développement local.
 */
export function initGA() {
  if (initialized) return;
  if (import.meta.env.PROD) {
    ReactGA.initialize(MEASUREMENT_ID, {
      gtagOptions: { send_page_view: false },
    });
    initialized = true;
    console.log("[GA4] Initialized with ID:", MEASUREMENT_ID);
  } else {
    console.log("[GA4] Skipped initialization (development mode)");
  }
}

/**
 * Envoie un événement "page_view" à GA4.
 * Le chemin est masqué (jetons, email) avant tout envoi.
 * @param {string} path - Le chemin de la page (location.pathname)
 */
export function trackPageView(path) {
  const safePath = redactTrackedPath(path);
  if (!initialized) {
    // Tentative d'initialisation différée (au cas où trackPageView soit appelé
    // avant initGA dans le flux de l'application)
    if (import.meta.env.PROD) {
      initGA();
    } else {
      console.log(`[GA4] Track page view skipped (dev): ${safePath}`);
      return;
    }
  }
  // GA4 bâtit ses rapports sur page_location, lu par défaut dans
  // document.location (jeton compris) : on le remplace par l'URL masquée.
  // « set » le garde aussi pour les événements automatiques de la page.
  const pageLocation = trackedPageLocation(window.location.origin, path, window.location.search);
  ReactGA.set({ page_location: pageLocation });
  ReactGA.send({ hitType: "pageview", page: safePath, location: pageLocation });
  console.log(`[GA4] Page view tracked: ${safePath}`);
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
    .then(() => console.log(`[Track] Page visit saved: ${safePath}`))
    .catch(() => {}); // silencieux — ne doit jamais bloquer l'app
}
