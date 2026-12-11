import api from "./api.js";

export const pfePackService = {
  register: (data, config) => api.post("/pfe-pack/registrations", data, config),
  getRegistrations: () => api.get("/pfe-pack/registrations"),
  importContacts: (contacts, program = "pfe-pack") => api.post("/pfe-pack/registrations/import", { contacts, program }),
  addManualRegistration: (contact) => api.post("/pfe-pack/registrations/manual", contact),
  getRegistration: (id) => api.get(`/pfe-pack/registrations/${id}`),
  updateAdminRegistration: (id, contact) => api.patch(`/pfe-pack/registrations/${id}/contact`, contact),
  // Suivi par l'équipe : "new" | "contacted" | "confirmed" (admin uniquement).
  updateStatus: (id, status, contactNote) => api.patch(`/pfe-pack/registrations/${id}/status`, {
    status,
    ...(contactNote === undefined ? {} : { contactNote }),
  }),
  // Rappel programmé aujourd'hui, uniquement visible par l'admin qui le planifie.
  scheduleCallback: (id, callbackAt, note) => api.patch(`/pfe-pack/registrations/${id}/callback`, { callbackAt, note }),
};
