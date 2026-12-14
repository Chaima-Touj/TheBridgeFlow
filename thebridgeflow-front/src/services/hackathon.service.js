import api from "./api.js";

export const hackathonService = {
  submit: (participant) => api.post("/hackathon/participants", participant),
  getParticipants: () => api.get("/hackathon/participants"),
  addParticipant: (participant) => api.post("/hackathon/participants/admin", participant),
};
