export function shouldShowWhatsAppOptInPrompt(user) {
  return Boolean(
    user
    && user.role === "étudiant"
    && user.whatsappOptIn !== true
    && !user.whatsappOptOutAt
  );
}
