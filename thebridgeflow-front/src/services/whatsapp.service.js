import api from "./api.js";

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
};
