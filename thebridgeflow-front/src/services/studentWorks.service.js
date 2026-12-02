import api from "./api.js";
import { getToken } from "../utils/tokenStorage.js";

const encodeQuery = (params = {}) => Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ""));

export const studentWorksService = {
  list: (kind, params = {}) => api.get("/student-works", { params: { kind, ...encodeQuery(params) } }),
  get: (id) => api.get(`/student-works/${encodeURIComponent(id)}`),
  requestDownload: (id) => api.post(`/student-works/${encodeURIComponent(id)}/download`),
  adminList: (kind) => api.get("/student-works/admin", { params: encodeQuery({ kind }) }),
  create: (data) => api.post("/student-works", data),
  update: (id, data) => api.patch(`/student-works/${encodeURIComponent(id)}`, data),
  remove: (id) => api.delete(`/student-works/${encodeURIComponent(id)}`),
  // Champs proposés à partir du texte du PDF déposé (lecture par le serveur).
  extractFields: (data) => api.post("/student-works/extract", data, { timeout: 60000 }),
  reorder: (kind, ids) => api.put("/student-works/order", { kind, ids }),
  downloads: (params = {}) => api.get("/student-works/admin/downloads", { params: encodeQuery(params) }),
  // Envoi de secours quand l'onglet se ferme (brouillon en cours) : fetch
  // « keepalive » survit à la fermeture de la page, contrairement à axios.
  saveOnUnload: (id, body) => {
    const token = getToken();
    const url = `${api.defaults.baseURL}/student-works${id ? `/${encodeURIComponent(id)}` : ""}`;
    try {
      fetch(url, {
        method: id ? "PATCH" : "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      }).catch(() => {});
    } catch { /* fermeture de page : rien d'autre à faire */ }
  },
  fileUrl: (url) => {
    if (!url || /^https?:\/\//i.test(url)) return url;
    const base = new URL(api.defaults.baseURL || window.location.origin, window.location.origin);
    return new URL(url, base.origin).href;
  },
};
