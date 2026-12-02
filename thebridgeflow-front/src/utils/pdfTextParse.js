/* Découpage du texte d'une page PDF (éléments renvoyés par pdf.js
   getTextContent) : fonctions pures, testées sans navigateur. */

// Lignes du texte d'une page (pdf.js indique les fins de ligne).
export function pageTextFromItems(items = []) {
  return items
    .map((item) => `${item.str ?? ""}${item.hasEOL ? "\n" : " "}`)
    .join("")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Texte écrit en plus grands caractères sur la page (en général le titre).
export function largestTextFromItems(items = []) {
  const sized = items
    .filter((item) => item.str?.trim())
    .map((item) => ({ text: item.str.trim(), size: Math.abs(item.height || item.transform?.[3] || 0) }));
  const max = Math.max(0, ...sized.map((item) => item.size));
  if (!max) return "";
  return sized.filter((item) => item.size >= max * 0.85).map((item) => item.text).join(" ").replace(/\s+/g, " ").trim().slice(0, 300);
}
