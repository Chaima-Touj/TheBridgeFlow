const TUNISIAN_MOBILE_PATTERN = /^216\d{8}$/;

export function normalizeWhatsAppPhone(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || !/^\+?[\d\s().-]+$/.test(trimmed)) return null;

  let digits = trimmed.replace(/[\s().-]/g, "").replace(/^\+/, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 8) digits = `216${digits}`;

  return TUNISIAN_MOBILE_PATTERN.test(digits) ? digits : null;
}

export function formatTunisianPhoneFromWhatsApp(value) {
  const phone = normalizeWhatsAppPhone(value);
  if (!phone) return null;
  const digits = phone.slice(3);
  return `+216 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}
