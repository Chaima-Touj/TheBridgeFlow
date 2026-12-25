// Numéro mobile tunisien : 8 chiffres dont le premier est un préfixe mobile
// (2 Ooredoo, 3 MVNO, 4 / 9 Tunisie Telecom, 5 Orange). Les fixes (7x), les
// numéros spéciaux (8x) et les préfixes non attribués sont refusés : ce numéro
// sert aussi d'adresse WhatsApp pour les annonces. Même règle que le serveur
// (thebridgeflow-back/utils/tunisianPhone.js).
export const TUNISIAN_MOBILE_PATTERN = /^[23459]\d{7}$/;

/**
 * 8 chiffres locaux d'un numéro mobile tunisien, ou null. Accepte l'indicatif
 * (+216, 00216 ou 216 devant 8 chiffres) et les séparateurs courants
 * (espaces, points, tirets, parenthèses).
 */
export function tunisianMobileDigits(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || !/^\+?[\d\s().-]+$/.test(trimmed)) return null;

  let digits = trimmed.replace(/[\s().-]/g, "");
  const international = digits.startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("216")) digits = digits.slice(3);
  else if (international) return null;

  return TUNISIAN_MOBILE_PATTERN.test(digits) ? digits : null;
}

export function formatTunisianMobile(digits) {
  return `+216 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}

/** "+216 XX XXX XXX", "" pour une valeur vide, null si le numéro est invalide. */
export function normalizeTunisianPhone(value) {
  if (typeof value !== "string") return null;
  if (!value.trim()) return "";
  const digits = tunisianMobileDigits(value);
  return digits ? formatTunisianMobile(digits) : null;
}

export function isValidTunisianPhone(value) {
  return Boolean(normalizeTunisianPhone(value));
}

/**
 * Champ téléphone d'un formulaire de profil : vide, laissé tel quel (ancien
 * numéro saisi avant la règle « mobile uniquement », qui ne doit pas bloquer
 * le reste du formulaire) ou numéro mobile valide.
 */
export function isPhoneEditAllowed(value, initialPhone = "") {
  const phone = typeof value === "string" ? value.trim() : "";
  return !phone || phone === String(initialPhone || "").trim() || isValidTunisianPhone(phone);
}
