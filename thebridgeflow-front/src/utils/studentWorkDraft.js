/* Brouillon d'un document étudiant (présentation ou rapport) : enregistré
   automatiquement pendant la saisie. Seules les valeurs que le serveur accepte
   déjà sont envoyées ; une saisie en cours (lien Drive incomplet, année à
   moitié tapée) attend d'être complète. */

const DRIVE_LINK = /^https:\/\/(?:drive|docs)\.google\.com\/\S*(?:\/d\/[\w-]{10,}|[?&]id=[\w-]{10,})/;

export const isCompleteDriveLink = (value) => DRIVE_LINK.test(String(value || "").trim());

export function draftPayload(form) {
  const payload = {
    kind: form.kind,
    reportType: form.kind === "report" ? form.reportType : "pfe",
    title: String(form.title || "").trim(),
    summary: String(form.summary || ""),
    university: String(form.university || "").trim(),
    company: String(form.company || "").trim(),
    domain: String(form.domain || "").trim(),
    technologies: [...(form.technologies || [])],
  };
  const year = String(form.year ?? "").trim();
  if (!year) payload.year = null;
  else if (/^\d{4}$/.test(year) && Number(year) >= 2000 && Number(year) <= 2100) payload.year = Number(year);
  const thumbnail = String(form.thumbnail || "");
  if (!thumbnail || thumbnail.startsWith("data:image/") || isCompleteDriveLink(thumbnail)) payload.thumbnail = thumbnail;
  if (form.media?.provider === "upload" && form.media.upload) payload.media = { provider: "upload", upload: form.media.upload };
  else if (form.media?.provider === "google_drive" && isCompleteDriveLink(form.media.driveUrl)) payload.media = { provider: "google_drive", driveUrl: form.media.driveUrl.trim() };
  return payload;
}

// Un nouveau brouillon n'est créé qu'à partir du moment où quelque chose a été saisi.
export function hasDraftContent(payload) {
  return Boolean(payload.title || payload.summary.trim() || payload.university || payload.company || payload.domain
    || payload.technologies.length || payload.year || payload.thumbnail || payload.media);
}

// Champs modifiés depuis le dernier enregistrement (envoi partiel).
export function changedFields(payload, saved = {}) {
  return Object.fromEntries(Object.entries(payload).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(saved[key])));
}
