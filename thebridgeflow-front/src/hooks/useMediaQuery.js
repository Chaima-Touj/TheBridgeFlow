import { useCallback, useSyncExternalStore } from "react";

/** Vrai tant que la requête média correspond ; suit le redimensionnement de la fenêtre. */
export default function useMediaQuery(query) {
  const subscribe = useCallback((onChange) => {
    const media = window.matchMedia(query);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
