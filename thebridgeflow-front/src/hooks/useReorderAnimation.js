import { useCallback, useLayoutEffect, useRef } from "react";

/* Animation d'une grille réordonnée : chaque carte glisse de son ancienne
   place vers la nouvelle au lieu de sauter (technique « FLIP »).
   - Les éléments animés portent l'attribut data-reorder-key.
   - snapshot() est appelé juste AVANT le changement d'ordre (positions
     actuelles) ; l'animation est jouée au rendu suivant, puis les positions
     mémorisées sont oubliées (jamais réutilisées plus tard, même si l'ordre
     n'a finalement pas changé).
   - Aucune animation si le système demande de réduire les animations. */
export function useReorderAnimation(containerRef, { duration = 200 } = {}) {
  const before = useRef(null);

  const snapshot = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const positions = new Map();
    for (const element of container.querySelectorAll("[data-reorder-key]")) {
      positions.set(element.dataset.reorderKey, element.getBoundingClientRect());
    }
    before.current = positions;
  }, [containerRef]);

  // Après chaque rendu (sans dépendances) : rien à faire sans positions mémorisées.
  useLayoutEffect(() => {
    const previous = before.current;
    if (!previous) return;
    before.current = null;
    const container = containerRef.current;
    if (!container || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    for (const element of container.querySelectorAll("[data-reorder-key]")) {
      const old = previous.get(element.dataset.reorderKey);
      if (!old || typeof element.animate !== "function") continue;
      // Une animation encore en cours fausserait la mesure de la nouvelle place.
      element.getAnimations?.().forEach((animation) => animation.cancel());
      const now = element.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      if (!dx && !dy) continue;
      element.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }],
        { duration, easing: "cubic-bezier(0.2, 0, 0, 1)" },
      );
    }
  });

  return snapshot;
}
