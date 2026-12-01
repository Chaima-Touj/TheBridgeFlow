import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { AuthProvider } from "./context/AuthContext.jsx";
import { ThemeProvider } from "./context/ThemeContext.jsx";
import { LangProvider } from "./context/LangContext.jsx";
import { i18nReady } from "./i18n/index.js";
import App from "./App.jsx";
import { canonicalHostUrl } from "./utils/canonicalHost.js";
import "./index.css";

// www.9antra.tn → 9antra.tn (même page) : une seule adresse, donc la même
// session, la même API et la même connexion Google dans tous les navigateurs.
const canonicalUrl = canonicalHostUrl(window.location, import.meta.env.VITE_API_URL);

// Après un déploiement, un onglet resté ouvert peut demander un ancien chunk
// (404) : on recharge la page pour récupérer la nouvelle version. Une seule
// fois par minute (sessionStorage) pour ne jamais boucler ; au-delà, l'erreur
// remonte à l'ErrorBoundary (message + bouton « Recharger »).
const CHUNK_RELOAD_KEY = "chunk-reload-at";
window.addEventListener("vite:preloadError", (event) => {
  try {
    const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY)) || 0;
    if (Date.now() - lastReload < 60_000) return;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  } catch {
    return; // sessionStorage indisponible : pas de rechargement automatique
  }
  event.preventDefault();
  window.location.reload();
});

if (canonicalUrl) {
  window.location.replace(canonicalUrl);
} else {
  // Premier rendu une fois les textes de la langue choisie chargés : aucune
  // clé de traduction brute à l'écran (anglais et arabe sont chargés à part).
  i18nReady.finally(() => {
    createRoot(document.getElementById("root")).render(
      <StrictMode>
        <BrowserRouter>
          {/* Respecte « réduire les animations » du système pour framer-motion. */}
          <MotionConfig reducedMotion="user">
            <ThemeProvider>
              <LangProvider>
                <AuthProvider>
                  <App />
                </AuthProvider>
              </LangProvider>
            </ThemeProvider>
          </MotionConfig>
        </BrowserRouter>
      </StrictMode>
    );
  });
}
