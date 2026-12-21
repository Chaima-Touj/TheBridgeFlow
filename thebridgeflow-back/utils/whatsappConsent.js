export function buildWhatsAppConsentUpdate({
  optIn,
  wasOptedIn = false,
  optedInAt = null,
  optedOutAt = null,
  now = new Date(),
}) {
  if (typeof optIn !== "boolean") throw new TypeError("WhatsApp consent must be a boolean.");

  if (optIn) {
    return {
      whatsappOptIn: true,
      whatsappOptInAt: wasOptedIn && !optedOutAt ? optedInAt || now : now,
      whatsappOptOutAt: null,
    };
  }

  return {
    whatsappOptIn: false,
    whatsappOptInAt: optedInAt,
    whatsappOptOutAt: wasOptedIn ? now : optedOutAt,
  };
}
