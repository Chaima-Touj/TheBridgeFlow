import axios from "axios";
import i18next from "i18next";
import { getToken, clearToken } from "../utils/tokenStorage.js";
import { clearPrivateCaches } from "../utils/clearPrivateCaches.js";
import { createApiMessageInterceptor } from "../utils/apiMessages.js";
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
});

// Case reCAPTCHA v2 « Je ne suis pas un robot » : les formulaires protégés
// (connexion, inscription, vérification email, mot de passe oublié, contact,
// newsletter, Pack PFE, candidature) passent { recaptchaToken } dans la config
// de la requête via useRecaptchaCheckbox(). L'ancien reCAPTCHA v3 invisible
// n'est plus utilisé : il bloquait la connexion de vrais étudiants.
api.interceptors.request.use((config) => {
  if (config.recaptchaToken) {
    config.headers = config.headers || {};
    config.headers["X-Recaptcha-Token"] = config.recaptchaToken;
    config.headers["X-Recaptcha-Version"] = "v2";
  }
  return config;
});

// Injecter le token Bearer automatiquement sur chaque requête
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Routes publiques où un 401 signifie "identifiants invalides", pas "token
// expiré" — aucun token n'est en jeu sur ces requêtes, donc pas de
// clearToken()/redirection automatique : le composant appelant (ex.
// Login.jsx) doit pouvoir afficher son propre message d'erreur.
const PUBLIC_AUTH_ROUTES = /\/auth\/(login|register)(\?|$)/;

// Messages de l'API (rédigés en français par le backend) traduits en anglais
// et en arabe ; le texte d'origine reste disponible dans data.messageFr.
// La table de correspondance n'est téléchargée qu'en anglais ou en arabe.
const apiMessages = createApiMessageInterceptor({
  getLanguage: () => i18next.resolvedLanguage || i18next.language,
  getT: (language) => i18next.getFixedT(language),
  loadTable: () => import("../utils/apiMessages.table.js"),
});
api.interceptors.response.use(apiMessages.onFulfilled, apiMessages.onRejected);

// Gestion globale des erreurs
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isPublicAuthRoute = PUBLIC_AUTH_ROUTES.test(error.config?.url || "");
    if (error.response?.status === 401 && !isPublicAuthRoute) {
      // Token expiré ou invalide — nettoyage et redirection
      clearToken();
      // On ne supprime plus "user" car il n'est plus stocké dans localStorage
      // Cache API du service worker vidé avant la redirection (rechargement
      // complet de la page) ; attente plafonnée pour ne jamais bloquer.
      clearPrivateCaches({ timeoutMs: 1500 }).then(() => {
        window.location.href = "/login";
      });
    }
    return Promise.reject(error);
  }
);

export default api;
