import api from "./api.js";

export const settingsService = {
  // Public : images base64 remplacées par leur adresse /api/images (pages publiques).
  get:      ()     => api.get("/settings"),
  // Admin : document complet, base64 compris (formulaires du dashboard).
  getAdmin: ()     => api.get("/settings/admin"),
  update:   (data) => api.patch("/settings", data),
};
