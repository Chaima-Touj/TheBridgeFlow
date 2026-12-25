/* ── Fenêtre de service WhatsApp (24 h) ───────────────────────────────────────
   Un message libre (texte) n'est accepté par Meta que dans les 24 h qui
   suivent le dernier message REÇU de ce numéro (un clic sur un bouton compte
   aussi). Au-delà, seul un modèle approuvé peut être envoyé. Une marge d'une
   minute évite d'envoyer un texte que Meta refuserait (erreur 131047) parce
   que la fenêtre se ferme pendant l'envoi. */

export const WHATSAPP_WINDOW_MS = 24 * 60 * 60_000;
export const WHATSAPP_WINDOW_MARGIN_MS = 60_000;

function toDate(value) {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * État de la fenêtre de 24 h à partir du dernier message reçu.
 * @returns {{ expiresAt: Date|null, open: boolean, remainingMs: number }}
 *   expiresAt : fin de la fenêtre (null si aucun message reçu) ;
 *   open      : envoi libre possible maintenant (marge de sécurité comprise) ;
 *   remainingMs : temps restant avant la fin réelle de la fenêtre (0 si fermée).
 */
export function whatsappWindowState(lastIncomingAt, now = new Date()) {
  const last = toDate(lastIncomingAt);
  const current = toDate(now) || new Date();
  if (!last) return { expiresAt: null, open: false, remainingMs: 0 };
  const expiresAt = new Date(last.getTime() + WHATSAPP_WINDOW_MS);
  const remainingMs = Math.max(0, expiresAt.getTime() - current.getTime());
  return {
    expiresAt,
    open: current.getTime() < expiresAt.getTime() - WHATSAPP_WINDOW_MARGIN_MS,
    remainingMs,
  };
}
