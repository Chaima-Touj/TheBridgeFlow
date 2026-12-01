import { Component } from "react";
import { useTranslation } from "react-i18next";

function ErrorFallback() {
  const { t } = useTranslation();
  return (
    <main id="main-content" tabIndex={-1} className="app-error">
      <div className="app-error__box" role="alert">
        <h1 className="app-error__title">{t("errorBoundary.title")}</h1>
        <p className="app-error__text">{t("errorBoundary.message")}</p>
        <div className="app-error__actions">
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            {t("errorBoundary.reload")}
          </button>
          {/* Lien classique (pas <Link>) : rechargement complet vers l'accueil. */}
          <a href="/" className="btn btn-outline">{t("notFound.backHome")}</a>
        </div>
      </div>
    </main>
  );
}

/**
 * Filet de sécurité autour des routes : une erreur de rendu ou un chunk de
 * page introuvable (onglet ouvert avant un déploiement) affiche un message
 * traduit avec un bouton de rechargement au lieu d'une page blanche.
 * `resetKey` (le pathname) efface l'erreur quand l'utilisateur change de page.
 */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("[ErrorBoundary]", error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    return this.state.error ? <ErrorFallback /> : this.props.children;
  }
}
