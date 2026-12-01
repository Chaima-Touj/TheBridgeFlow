import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/**
 * React Router ne réinitialise pas la position de scroll entre les
 * navigations (contrairement à un chargement de page classique) — sans ça,
 * suivre un lien vers une autre page laisse le scroll à sa position
 * précédente. Ne réagit qu'au changement de pathname, pas de `state`, pour
 * ne pas interférer avec le scroll ciblé vers une ancre (ex. navigate("/",
 * { state: { scrollTo: "about" } })) géré séparément par la page cible.
 *
 * Accessibilité : après une navigation (pas au premier chargement), le focus
 * passe sur le contenu principal (#main-content) sans faire défiler, pour
 * que le clavier et les lecteurs d'écran repartent du début de la nouvelle
 * page. Rien n'est fait pour un lien vers une ancre (#...) ou un scroll
 * ciblé (state.scrollTo) : la page cible gère alors le défilement.
 */
export default function ScrollToTop() {
  const { pathname, hash, state } = useLocation();
  const previousPathname = useRef(null);
  const scrollTarget = state?.scrollTo;

  useEffect(() => {
    // `behavior: "instant"` overrides the global `scroll-behavior: smooth`
    // (index.css) — without it, this would animate over ~1s instead of
    // landing on the new page already at the top. Aucun mouvement animé :
    // compatible avec « réduire les animations ».
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });

    // Premier chargement (ou double exécution de StrictMode) : pas de focus.
    const isNavigation = previousPathname.current !== null && previousPathname.current !== pathname;
    previousPathname.current = pathname;
    if (!isNavigation || hash || scrollTarget) return undefined;
    // Laisse la page (chargée à la demande) monter son <main> et son titre.
    const timer = window.setTimeout(() => {
      document.getElementById("main-content")?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uniquement au changement de page
  }, [pathname]);

  return null;
}
