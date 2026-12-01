import api from "./api.js";

const encodeQuery = (params = {}) => Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ""));

export const studentWorksService = {
  list: (kind, params = {}) => api.get("/student-works", { params: { kind, ...encodeQuery(params) } }),
  get: (id) => api.get(`/student-works/${encodeURIComponent(id)}`),
  requestDownload: (id) => api.post(`/student-works/${encodeURIComponent(id)}/download`),
  adminList: (kind) => api.get("/student-works/admin", { params: encodeQuery({ kind }) }),
  create: (data) => api.post("/student-works", data),
  update: (id, data) => api.patch(`/student-works/${encodeURIComponent(id)}`, data),
  remove: (id) => api.delete(`/student-works/${encodeURIComponent(id)}`),
  reorder: (kind, ids) => api.put("/student-works/order", { kind, ids }),
  downloads: (params = {}) => api.get("/student-works/admin/downloads", { params: encodeQuery(params) }),
  fileUrl: (url) => {
    if (!url || /^https?:\/\//i.test(url)) return url;
    const base = new URL(api.defaults.baseURL || window.location.origin, window.location.origin);
    return new URL(url, base.origin).href;
  },
};
