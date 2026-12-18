import api from "./api.js";

export const newsService = {
  getAll:  (limit)  => api.get(limit ? `/news?limit=${limit}` : "/news"),
  getAdmin: () => api.get("/news/admin"),
  getWhatsAppRecipients: (id) => api.get(`/news/${id}/whatsapp-recipients`),
  getOne:  (id)     => api.get(`/news/${id}`),

  createNews: (formData)     => api.post("/news", formData),
  updateNews: (id, formData) => api.put(`/news/${id}`, formData),
  deleteNews: (id)           => api.delete(`/news/${id}`),
};
