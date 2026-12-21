import api from "./api.js";

export const whatsappService = {
  getDashboard: () => api.get("/whatsapp/dashboard"),
};
