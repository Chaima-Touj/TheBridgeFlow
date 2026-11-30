// Neutralise la syntaxe regex d'un texte saisi par l'utilisateur avant de le
// passer à $regex / new RegExp (recherche littérale, pas d'injection ReDoS).
// Implémentation unique, ré-exportée par candidateFollowUp.js et
// validateEventParticipationRequest.js (comportement inchangé).
export function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
