import { formatTunisianMobile, tunisianMobileDigits } from "./tunisianPhone.js";

// Format attendu par l'API WhatsApp Cloud : indicatif + numéro, sans « + »
// ni espaces (216XXXXXXXX), uniquement pour un numéro mobile tunisien.
export function normalizeWhatsAppPhone(value) {
  const digits = tunisianMobileDigits(value);
  return digits ? `216${digits}` : null;
}

export function formatTunisianPhoneFromWhatsApp(value) {
  const digits = tunisianMobileDigits(value);
  return digits ? formatTunisianMobile(digits) : null;
}

// Séparateurs que tunisianMobileDigits ignore : \s de JavaScript (espaces
// insécables compris), parenthèses, points et tirets. Les espaces Unicode sont
// écrits en clair dans la classe : le \s de MongoDB ne couvre que l'ASCII.
const SEPARATORS = "[\\s\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000\ufeff().-]*";

/**
 * Filtre Mongo qui retrouve un numéro enregistré dans n'importe quel format
 * accepté pour l'envoi (« +216 22 345 678 », « 22345678 », « (216) 22-345-678 »,
 * « 00 216 … », « + 216 … »…) : les anciens comptes ont gardé le numéro tel
 * qu'il a été saisi, et un STOP doit toujours retrouver le compte.
 */
export function storedPhoneMatcher(value) {
  const digits = tunisianMobileDigits(value);
  if (!digits) return null;
  const s = SEPARATORS;
  const prefix = `(?:(?:\\+${s}|0${s}0${s})?2${s}1${s}6${s})?`;
  return new RegExp(`^${s}${prefix}${digits.split("").join(s)}${s}$`);
}
