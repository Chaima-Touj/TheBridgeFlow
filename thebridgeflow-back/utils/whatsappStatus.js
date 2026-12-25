/* ── Statuts des messages WhatsApp d'une campagne ────────────────────────────
   Meta envoie sent → delivered → read par webhook, parfois dans le désordre
   (un « read » peut arriver avant le « delivered »). Un statut ne recule donc
   jamais : read ne redevient pas delivered, et un « failed » ne remplace qu'un
   message seulement envoyé (un message délivré ou lu a bien été reçu). */

const STATUS_RANK = { pending: 0, sending: 0, sent: 1, failed: 2, delivered: 3, read: 4 };

export const WHATSAPP_MESSAGE_STATUSES = ["pending", "sending", "sent", "delivered", "read", "failed", "skipped"];

export function whatsappStatusRank(status) {
  return Object.hasOwn(STATUS_RANK, status) ? STATUS_RANK[status] : -1;
}

/** Vrai si une mise à jour de statut (webhook) doit remplacer le statut actuel. */
export function shouldApplyWhatsAppStatus(current, update) {
  const currentRank = whatsappStatusRank(current?.status);
  const nextRank = whatsappStatusRank(update?.status);
  if (nextRank < 0 || currentRank < 0) return false;
  if (currentRank > nextRank) return false;
  if (currentRank === nextRank) {
    const currentAt = current.statusUpdatedAt ? new Date(current.statusUpdatedAt).getTime() : null;
    const nextAt = update.statusUpdatedAt ? new Date(update.statusUpdatedAt).getTime() : null;
    if (currentAt !== null && (nextAt === null || currentAt >= nextAt)) return false;
  }
  return true;
}

// Filtres cumulés, identiques aux compteurs : « envoyés » regroupe tout ce
// que Meta a accepté (envoyé, délivré, lu), « délivrés » ce qui a été reçu.
export const WHATSAPP_STATUS_FILTERS = {
  pending: ["pending", "sending"],
  sent: ["sent", "delivered", "read"],
  delivered: ["delivered", "read"],
  read: ["read"],
  failed: ["failed"],
  skipped: ["skipped"],
};

/** Compteurs cumulés d'une campagne à partir du nombre de messages par statut. */
export function cumulativeWhatsAppCounts(raw = {}) {
  const count = (status) => Math.max(0, Number(raw[status]) || 0);
  return {
    recipients: WHATSAPP_MESSAGE_STATUSES.reduce((total, status) => total + count(status), 0),
    sent: count("sent") + count("delivered") + count("read"),
    delivered: count("delivered") + count("read"),
    read: count("read"),
    failed: count("failed"),
    pending: count("pending") + count("sending"),
    skipped: count("skipped"),
  };
}
