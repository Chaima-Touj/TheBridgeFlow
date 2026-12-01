/* Liste d'étiquettes (technologies d'un document étudiant) : un texte comme
   « Angular 12, Spring Boot; JWT » ou une liste collée ligne par ligne devient
   des étiquettes séparées. Pas de découpage sur les espaces ni sur « / »
   (« Angular 12 », « CI/CD », « Node.js » restent entiers). */

const SEPARATORS = /[,;\n\r•|]+/;

export function splitTags(text) {
  return String(text ?? "")
    .split(SEPARATORS)
    .map((item) => item.replace(/^[\s\-–—·*]+/, "").replace(/[\s.]+$/, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export const hasTagSeparator = (text) => SEPARATORS.test(String(text ?? ""));

/** Ajoute des étiquettes sans doublon (casse ignorée), dans la limite autorisée. */
export function mergeTags(existing, incoming, { max = 20, maxLength = 60 } = {}) {
  const tags = [...existing];
  const seen = new Set(existing.map((tag) => tag.toLocaleLowerCase()));
  const rejected = { duplicates: 0, tooLong: 0, overLimit: 0 };
  for (const tag of incoming) {
    if (tag.length > maxLength) { rejected.tooLong += 1; continue; }
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) { rejected.duplicates += 1; continue; }
    if (tags.length >= max) { rejected.overLimit += 1; continue; }
    seen.add(key);
    tags.push(tag);
  }
  return { tags, added: tags.length - existing.length, rejected };
}
