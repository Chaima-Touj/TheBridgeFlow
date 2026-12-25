import { BREAKPOINTS } from "../constants/breakpoints.js";

/**
 * Les niveaux de la barre de navigation publique, du plus large au plus
 * étroit (tailles et espacements : voir SiteNavbar.css) :
 *  - "large"     : la maquette de référence, à partir de 1536px
 *  - "medium"    : resserré, à partir de 1280px
 *  - "small"     : en dessous de 1280px, ou quand "medium" ne tient pas
 *  - "tight"     : comme small, « Se connecter » réduit à son icône
 *  - "minimal"   : comme tight, logo réduit à l'icône (noms masqués à
 *                  l'écran, toujours lus par les lecteurs d'écran)
 *  - "collapsed" : liens masqués, menu hamburger
 */
export const NAV_MODES = Object.freeze({
  LARGE: "large",
  MEDIUM: "medium",
  SMALL: "small",
  TIGHT: "tight",
  MINIMAL: "minimal",
  COLLAPSED: "collapsed",
});

/**
 * Niveaux mesurés par une sonde chacun, du plus large au plus étroit.
 * "collapsed" n'en fait pas partie : c'est le repli quand aucun ne tient.
 */
export const NAV_MEASURED_LEVELS = Object.freeze([
  NAV_MODES.LARGE,
  NAV_MODES.MEDIUM,
  NAV_MODES.SMALL,
  NAV_MODES.TIGHT,
  NAV_MODES.MINIMAL,
]);

/** Largeur de fenêtre à partir de laquelle un niveau est autorisé. */
export const NAV_MIN_VIEWPORT = Object.freeze({
  [NAV_MODES.LARGE]: BREAKPOINTS.wideXl,
  [NAV_MODES.MEDIUM]: BREAKPOINTS.wide,
});

/**
 * Largeur disponible pour la rangée : la place de la barre de défilement est
 * gardée même quand elle est masquée. Ouvrir le menu hamburger la masque (page
 * figée) ; sans cette réserve, la barre élargie de quelques pixels repassait au
 * menu complet, qui refermait le hamburger, et ainsi de suite.
 *
 * @param {number} barWidth largeur mesurée de la barre
 * @param {number} viewport largeur de la fenêtre, barre de défilement comprise
 * @param {number} widest   barre de défilement la plus large vue jusqu'ici
 * @returns {{ room: number, widest: number }}
 */
export function navRoom(barWidth, viewport, widest) {
  const scrollbar = Math.max(0, viewport - barWidth);
  const reserved = Math.max(widest, scrollbar);
  return { room: barWidth - (reserved - scrollbar), widest: reserved };
}

/**
 * Choisit le niveau le plus riche autorisé pour cette fenêtre et qui tient
 * dans la largeur disponible : un lien n'est donc jamais coupé ni renvoyé à
 * la ligne, le menu hamburger prend le relais avant.
 *
 * @param {number} available largeur disponible pour la rangée, marges
 *   intérieures comprises
 * @param {number[]} widths  largeur naturelle de la rangée pour chaque
 *   niveau de NAV_MEASURED_LEVELS, dans le même ordre
 * @param {number} viewport  largeur de la fenêtre
 * @returns {"large" | "medium" | "small" | "tight" | "minimal" | "collapsed"}
 */
export function pickNavMode(available, widths, viewport) {
  const mode = NAV_MEASURED_LEVELS.find(
    (level, i) => viewport >= (NAV_MIN_VIEWPORT[level] ?? 0) && widths[i] <= available
  );
  return mode ?? NAV_MODES.COLLAPSED;
}
