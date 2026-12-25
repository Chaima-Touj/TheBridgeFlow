/**
 * Rafraîchissement périodique qui s'arrête quand l'onglet est en arrière-plan.
 *
 * Appelle `callback` toutes les `delayMs` millisecondes tant que la page est
 * visible ; onglet caché → aucun appel ; retour sur l'onglet → un appel
 * immédiat puis reprise du rythme. À utiliser dans un useEffect :
 *   useEffect(() => startVisiblePolling(load, 10_000, { immediate: true }), [key]);
 * Renvoie la fonction d'arrêt (à appeler au démontage).
 */
export function startVisiblePolling(callback, delayMs, { immediate = false, doc = globalThis.document } = {}) {
  let timer = null;
  let stopped = false;
  const isHidden = () => Boolean(doc?.hidden);

  const schedule = () => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(run, delayMs);
  };
  function run() {
    if (stopped) return;
    if (!isHidden()) callback();
    schedule();
  }
  const onVisibilityChange = () => {
    if (stopped || isHidden()) return;
    callback();
    schedule();
  };

  doc?.addEventListener?.("visibilitychange", onVisibilityChange);
  if (immediate) run();
  else schedule();

  return () => {
    stopped = true;
    clearTimeout(timer);
    doc?.removeEventListener?.("visibilitychange", onVisibilityChange);
  };
}
