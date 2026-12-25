import { escapeRegex } from "./escapeRegex.js";

// Lettres accentuées courantes (français, noms tunisiens translittérés), en
// minuscules et majuscules : la recherche « emilie » trouve « Émilie ».
const VARIANTS = {
  a: "aàâäáãAÀÂÄÁÃ",
  c: "cçCÇ",
  e: "eéèêëEÉÈÊË",
  i: "iîïíìIÎÏÍÌ",
  n: "nñNÑ",
  o: "oôöóòõOÔÖÓÒÕ",
  u: "uùûüúUÙÛÜÚ",
  y: "yÿýYŸÝ",
};

/**
 * Motif regex littéral (aucune syntaxe regex de l'utilisateur n'est
 * interprétée) qui ignore les accents des lettres courantes. À utiliser avec
 * l'option « i ».
 */
export function accentInsensitivePattern(text) {
  return [...String(text ?? "")].map((char) => {
    const base = char.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (!Object.hasOwn(VARIANTS, base) || base.length !== 1) return escapeRegex(char);
    // Accent absent de la liste (å, ū, ă…) : le caractère tapé reste accepté.
    const extra = VARIANTS[base].includes(char) ? "" : escapeRegex(char);
    return `[${VARIANTS[base]}${extra}]`;
  }).join("");
}
