import { GoogleOAuthProvider, GoogleLogin } from "@react-oauth/google";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../context/AuthContext.jsx";
import api from "../../services/api.js";

const ROUTES = {
  étudiant: "/dashboard/student",
  admin:    "/dashboard/admin",
};

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

/**
 * Bouton "Continuer avec Google" — gère le flux complet (popup Google,
 * vérification du token côté serveur, connexion). Se dégrade en bouton
 * désactivé si VITE_GOOGLE_CLIENT_ID n'est pas configuré (pas encore de
 * Client ID Google Cloud fourni).
 *
 * Le fournisseur Google est monté ici, et non autour de toute l'application :
 * le script Google Identity Services (accounts.google.com) n'est chargé que
 * sur les pages qui affichent ce bouton (connexion, inscription), dans la
 * langue de l'interface.
 */
export default function GoogleAuthButton({ onError }) {
  const { loginWithToken } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();

  const handleSuccess = async (credentialResponse) => {
    try {
      const { data } = await api.post("/auth/google", { credential: credentialResponse.credential });
      if (data.needsVerify) {
        navigate("/verify-email", { state: { email: data.email, from: location.state?.from } });
        return;
      }
      loginWithToken(data.token, data.user);
      const returnTo = location.state?.from;
      const safeReturnTo = typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//");
      navigate(safeReturnTo ? returnTo : ROUTES[data.user?.role] || "/dashboard/student");
    } catch (err) {
      onError?.(err.response?.data?.message || t("googleAuth.error"));
    }
  };

  if (!GOOGLE_CLIENT_ID) {
    return (
      <button
        type="button"
        className="auth-social-btn auth-social-btn--disabled"
        disabled
        title={t("googleAuth.unavailable")}
        aria-label={t("googleAuth.unavailable")}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
        </svg>
      </button>
    );
  }

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID} locale={i18n.resolvedLanguage || i18n.language || "fr"}>
      <div className="auth-social-btn--google-wrap" title={t("googleAuth.continue")}>
        <GoogleLogin
          onSuccess={handleSuccess}
          onError={() => onError?.(t("googleAuth.error"))}
          type="icon"
          shape="square"
          size="large"
          text="continue_with"
          width="48"
        />
      </div>
    </GoogleOAuthProvider>
  );
}
