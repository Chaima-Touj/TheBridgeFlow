import api from "./api.js";

const conversationPath = (phone) => `/whatsapp/conversations/${encodeURIComponent(phone)}`;
// Envoi vers Meta : le serveur attend la réponse de l'API avant de répondre.
// Au-delà, la bulle passe en échec local avec « Réessayer » (même clientId,
// donc jamais de doublon côté serveur).
const SEND_TIMEOUT_MS = 45_000;

export const whatsappService = {
  getDashboard: () => api.get("/whatsapp/dashboard"),
  // Reprend un envoi suspendu (token, permission, template…).
  resume: () => api.post("/whatsapp/resume"),
  // Remet en file les messages d'une actualité en échec avant envoi.
  retryFailed: (newsId) => api.post(`/whatsapp/campaigns/${encodeURIComponent(newsId)}/retry-failed`),
  // Étudiants ciblés par une actualité : { status, q, page, limit }.
  getCampaignMessages: (newsId, params = {}) => api.get(`/whatsapp/campaigns/${encodeURIComponent(newsId)}/messages`, { params }),
  // Statut + historique du consentement WhatsApp d'un étudiant.
  getStudentConsent: (studentId) => api.get(`/whatsapp/students/${encodeURIComponent(studentId)}/consent`),
  // Réabonnement par un admin, uniquement à la demande de l'étudiant.
  resubscribe: (studentId) => api.post(`/whatsapp/students/${encodeURIComponent(studentId)}/resubscribe`, { confirmStudentRequest: true }),

  /* ── Conversations (boîte de réception) ─────────────────────────────── */
  // { filter: all|unread|unknown|unsubscribed, q, page, limit } → { conversations, page, limit, total, counts, unreadConversations }.
  getConversations: (params = {}, config = {}) => api.get("/whatsapp/conversations", { ...config, params }),
  // → { conversation }.
  getConversation: (phone, config = {}) => api.get(conversationPath(phone), config),
  // { before, limit } → { conversation, messages, hasMore } ; { since } → { conversation, messages, serverTime }.
  getConversationMessages: (phone, params = {}, config = {}) => api.get(`${conversationPath(phone)}/messages`, { ...config, params }),
  // Réponse libre (fenêtre de 24 h ouverte) → { message, windowClosed }.
  sendConversationMessage: (phone, { text, clientId }) => api.post(`${conversationPath(phone)}/messages`, { text, clientId }, { timeout: SEND_TIMEOUT_MS }),
  // Modèles approuvés : { configured, templates, ignored, fetchedAt }.
  getTemplates: ({ refresh = false } = {}, config = {}) => api.get("/whatsapp/templates", { ...config, params: refresh ? { refresh: 1 } : {} }),
  // Modèle approuvé (fenêtre ouverte ou fermée) → { message }.
  sendConversationTemplate: (phone, { name, language, variables, clientId }) => api.post(
    `${conversationPath(phone)}/template`,
    { name, language, variables, clientId },
    { timeout: SEND_TIMEOUT_MS },
  ),
  // Marque le fil comme lu (+ statut « read » envoyé à Meta) → { conversation, readReceipt }.
  markConversationRead: (phone) => api.post(`${conversationPath(phone)}/read`),
  // Recherche d'étudiants pour lier un numéro inconnu → { students }.
  searchStudents: (q, config = {}) => api.get("/whatsapp/students", { ...config, params: { q } }),
  // Lier / délier un numéro (le numéro du profil de l'étudiant ne change pas) → { conversation }.
  linkConversation: (phone, studentId) => api.post(`${conversationPath(phone)}/link`, { studentId }),
  unlinkConversation: (phone) => api.delete(`${conversationPath(phone)}/link`),
  // Badge du menu → { unreadConversations }.
  getUnreadCount: (config = {}) => api.get("/whatsapp/unread-count", config),
};
