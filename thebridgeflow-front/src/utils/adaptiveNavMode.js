/**
 * Les niveaux de la barre de navigation publique, du plus large au plus
 * étroit :
 *  - "full"      : liens avec icônes, espacement normal
 *  - "compact"   : liens sans icônes, espacement resserré
 *  - "tight"     : comme compact, avec texte, logo et espacements réduits
 *  - "minimal"   : comme tight, logo réduit à l'icône (nom masqué à l'écran,
 *                  toujours lu par les lecteurs d'écran)
 *  - "collapsed" : liens masqués, menu hamburger
 */
export const NAV_MODES = Object.freeze({
  FULL: "full",
  COMPACT: "compact",
  TIGHT: "tight",
  MINIMAL: "minimal",
  COLLAPSED: "collapsed",
});

/**
 * Niveaux mesurés par une sonde chacun, du plus large au plus étroit.
 * "collapsed" n'en fait pas partie : c'est le repli quand aucun ne tient.
 */
export const NAV_MEASURED_LEVELS = Object.freeze([
  NAV_MODES.FULL,
  NAV_MODES.COMPACT,
  NAV_MODES.TIGHT,
  NAV_MODES.MINIMAL,
]);

/**
 * Choisit le niveau le plus riche qui tient dans la largeur disponible.
 *
 * @param {number} available largeur utilisable par le contenu de la rangée
 * @param {number[]} widths   largeur naturelle de la rangée pour chaque
 *   niveau de NAV_MEASURED_LEVELS, dans le même ordre
 * @returns {"full" | "compact" | "tight" | "minimal" | "collapsed"}
 */
export function pickNavMode(available, widths) {
  const index = widths.findIndex((width) => width <= available);
  return index === -1 ? NAV_MODES.COLLAPSED : NAV_MEASURED_LEVELS[index];
}
