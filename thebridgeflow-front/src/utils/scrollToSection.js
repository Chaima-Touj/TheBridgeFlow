// Défilement doux, sauf si l'utilisateur a demandé moins d'animations
// (prefers-reduced-motion) : saut direct dans ce cas.
export function scrollBehavior() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

export function scrollToSection(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
}
