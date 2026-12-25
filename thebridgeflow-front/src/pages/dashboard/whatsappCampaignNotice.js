// Avertissements affichés sous la case « Envoyer sur WhatsApp » avant la
// publication, à partir de GET /api/whatsapp/campaign-preview.
export const DEFAULT_WHATSAPP_DAILY_LIMIT = 250;

/**
 * @returns {Array<{ key: string, values?: object, tone: "warning" | "info" }>}
 *   clés i18n adminNews.* à afficher, dans l'ordre.
 */
export function getWhatsAppCampaignNotices(preview) {
  if (!preview) return [];
  const notices = [];
  const recipients = Number(preview.recipients) || 0;
  const dailyLimit = Number(preview.dailyLimit) || DEFAULT_WHATSAPP_DAILY_LIMIT;
  const days = Number(preview.estimatedDays) || 0;

  if (preview.sendingEnabled === false) {
    notices.push({ key: "whatsappSendingDisabled", tone: "warning" });
  } else if (preview.paused) {
    notices.push({ key: "whatsappSendingPaused", tone: "warning" });
  }
  if (recipients > dailyLimit || days > 1) {
    notices.push({
      key: "whatsappDailyLimitWarning",
      values: { count: recipients, limit: dailyLimit, days: Math.max(days, 2) },
      tone: "warning",
    });
  }
  return notices;
}
