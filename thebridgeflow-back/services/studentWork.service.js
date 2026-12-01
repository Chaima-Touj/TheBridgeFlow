import crypto from "node:crypto";
import path from "node:path";
import StudentWork from "../models/studentWork.model.js";
import StudentWorkDownload from "../models/studentWorkDownload.model.js";
import { mediaStore } from "./mediaUpload.service.js";
import { normalizeDriveUrl, isBase64Image } from "../utils/driveHelper.js";
import { publicImageValue } from "../utils/storedImage.js";
import { resolveStoredImageInput } from "./storedImage.service.js";

const TYPES = new Set(["presentation", "report"]);
const REPORT_TYPES = new Set(["stage", "pfe"]);
const FIELD_LIMITS = { title: 200, summary: 2000, university: 200, company: 200, domain: 120 };
const ID = /^[a-f\d]{24}$/i;
const DRIVE_ID = /^[\w-]{10,200}$/;
const FILE_REF = /^private\/student-works\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|mp4|m4v|mov|webm)$/i;
const MIME_BY_EXTENSION = { pdf: "application/pdf", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

function text(value, field, { required = false } = {}) {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") throw httpError(400, `Le champ « ${field} » doit être du texte.`);
  const result = value.trim();
  if (required && !result) throw httpError(400, `Le champ « ${field} » est obligatoire.`);
  if (result.length > FIELD_LIMITS[field]) throw httpError(400, `Le champ « ${field} » dépasse la longueur maximale autorisée.`);
  return result;
}

function normalizedDriveSource(value) {
  let url;
  try { url = new URL(String(value || "").trim()); } catch { throw httpError(400, "Ajoutez un lien Google Drive, Docs ou Slides valide."); }
  if (url.protocol !== "https:" || !["drive.google.com", "docs.google.com"].includes(url.hostname) || url.username || url.password) {
    throw httpError(400, "Le fichier doit être partagé depuis Google Drive, Docs ou Slides.");
  }
  const id = /\/(?:file|document|presentation)\/d\/([\w-]+)/.exec(url.pathname)?.[1]
    || url.searchParams.get("id");
  if (!id || !DRIVE_ID.test(id)) throw httpError(400, "Le lien Google Drive ne contient pas d’identifiant de fichier valide.");
  const isDocs = url.hostname === "docs.google.com";
  const docType = /\/presentation\//.test(url.pathname) ? "presentation" : /\/document\//.test(url.pathname) ? "document" : "";
  const embedUrl = isDocs && docType
    ? `https://docs.google.com/${docType}/d/${id}/preview`
    : `https://drive.google.com/file/d/${id}/preview`;
  return { driveUrl: url.toString(), embedUrl, id, isDocs, docType };
}

export async function prepareMedia(input, current) {
  if (input === undefined) return current;
  if (!input || typeof input !== "object" || Array.isArray(input)) throw httpError(400, "Le fichier du travail est invalide.");
  if (input.provider === "google_drive") {
    const drive = normalizedDriveSource(input.driveUrl);
    return { provider: "google_drive", driveUrl: drive.driveUrl, embedUrl: drive.embedUrl, file: "", mimeType: "", size: 0 };
  }
  if (input.provider === "upload") {
    let reference = typeof input.upload === "string" ? input.upload : input.file;
    if (!FILE_REF.test(String(reference || ""))) throw httpError(400, "Le fichier envoyé est introuvable : recommencez l’envoi depuis votre ordinateur.");
    // Même écriture que le fichier sur le disque (le nettoyage compare les noms exacts).
    reference = String(reference).toLowerCase();
    if (!(await mediaStore.storedWorkExists(reference))) throw httpError(400, "Le fichier envoyé est introuvable : recommencez l’envoi depuis votre ordinateur.");
    const extension = path.extname(reference).slice(1).toLowerCase();
    const filePath = mediaStore.storedWorkPath(reference);
    const fs = await import("node:fs/promises");
    const stats = await fs.stat(filePath);
    return { provider: "upload", driveUrl: "", embedUrl: "", file: reference, mimeType: MIME_BY_EXTENSION[extension], size: stats.size };
  }
  throw httpError(400, "Choisissez un lien Google Drive ou un fichier envoyé depuis votre ordinateur.");
}

// Nouveau document : placé après les autres documents du même type.
async function nextOrder(kind) {
  const last = await StudentWork.findOne({ kind }).sort({ order: -1 }).select("order").lean();
  return Number.isFinite(last?.order) ? last.order + 1 : 0;
}

export async function prepareWork(input, { current, userId } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw httpError(400, "Les informations du travail sont invalides.");
  const kind = input.kind ?? current?.kind;
  if (!TYPES.has(kind)) throw httpError(400, "Le type de document est invalide.");
  const reportType = kind === "presentation" ? "pfe" : (input.reportType ?? current?.reportType);
  if (kind === "report" && !REPORT_TYPES.has(reportType)) throw httpError(400, "Choisissez un rapport de stage ou de PFE.");
  // Brouillon (non publié) : peut être enregistré incomplet, par exemple
  // automatiquement pendant la saisie. Publier exige un titre et un document.
  const isPublished = input.isPublished === undefined ? Boolean(current?.isPublished) : input.isPublished === true;
  const title = text(input.title ?? current?.title, "title");
  if (isPublished && !title) throw httpError(400, "Ajoutez un titre avant de publier ce document.");
  const summary = text(input.summary ?? current?.summary, "summary");
  if (/[<>]/.test(summary)) throw httpError(400, "Le résumé doit être du texte brut, sans balises HTML.");
  const university = text(input.university ?? current?.university, "university");
  const company = text(input.company ?? current?.company, "company");
  const domain = text(input.domain ?? current?.domain, "domain");
  const rawYear = input.year === undefined ? current?.year : input.year;
  const year = rawYear === "" || rawYear === null || rawYear === undefined ? null : Number(rawYear);
  if (year !== null && (!Number.isInteger(year) || year < 2000 || year > 2100)) throw httpError(400, "L’année doit être comprise entre 2000 et 2100.");
  const rawTechnologies = input.technologies === undefined ? current?.technologies || [] : input.technologies;
  if (!Array.isArray(rawTechnologies) || rawTechnologies.length > 50) throw httpError(400, "La liste des technologies est invalide.");
  const technologies = [...new Set(rawTechnologies.map((item) => {
    if (typeof item !== "string") throw httpError(400, "Chaque technologie doit être du texte.");
    const value = item.trim();
    if (value.length > 60) throw httpError(400, "Une technologie dépasse 60 caractères.");
    return value;
  }).filter(Boolean))];
  if (technologies.length > 20) throw httpError(400, "Ajoutez au maximum 20 technologies.");

  const previousThumbnail = current?.thumbnail || "";
  let thumbnail = input.thumbnail === undefined ? previousThumbnail : input.thumbnail;
  if (typeof thumbnail !== "string") throw httpError(400, "La miniature est invalide.");
  thumbnail = thumbnail.trim();
  thumbnail = await resolveStoredImageInput(thumbnail, { kind: "work", id: current?._id, current: previousThumbnail });
  if (thumbnail && isBase64Image(thumbnail)) {
    if (!/^data:image\/(?:png|jpe?g|webp);base64,/i.test(thumbnail) || thumbnail.length > 5_000_000) {
      throw httpError(400, "La miniature doit être une image PNG, JPEG ou WebP de moins de 4 Mo.");
    }
  } else if (thumbnail) {
    const drive = normalizedDriveSource(thumbnail);
    thumbnail = normalizeDriveUrl(`https://drive.google.com/file/d/${drive.id}/preview`, "image");
  }
  const media = await prepareMedia(input.media, current?.media || undefined);
  if (isPublished && !media) throw httpError(400, "Ajoutez le document (lien Google Drive ou fichier depuis l’ordinateur) avant de publier.");
  if (media?.provider === "upload" && !media.file) throw httpError(400, "Le fichier envoyé est introuvable.");
  return {
    kind, reportType, title, summary, university, year, company, domain, technologies, thumbnail, media,
    isPublished,
    // L'ordre ne change que par PUT /api/student-works/order (glisser-déposer) :
    // un formulaire renvoyant une ancienne valeur ne peut pas l'écraser.
    order: current ? (current.order || 0) : await nextOrder(kind),
    createdBy: current?.createdBy || userId,
  };
}

export function serializeStudentWork(work) {
  const item = typeof work?.toObject === "function" ? work.toObject() : work;
  const extension = path.extname(item?.media?.file || "").slice(1).toLowerCase();
  const viewer = item?.media?.provider === "upload"
    ? { type: extension === "pdf" ? "pdf" : "video", url: `/api/student-works/${item._id}/file` }
    : { type: "embed", url: item?.media?.embedUrl || "" };
  return {
    _id: item._id,
    kind: item.kind,
    reportType: item.reportType,
    title: item.title,
    summary: item.summary,
    university: item.university,
    year: item.year,
    company: item.company,
    domain: item.domain,
    technologies: item.technologies || [],
    thumbnail: publicImageValue(item.thumbnail || "", "work", item._id),
    viewer,
    canDownload: item.kind === "report",
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function serializeAdminStudentWork(work) {
  const item = typeof work?.toObject === "function" ? work.toObject() : work;
  return {
    _id: item._id, kind: item.kind, reportType: item.reportType, title: item.title, summary: item.summary,
    university: item.university, year: item.year, company: item.company, domain: item.domain,
    technologies: item.technologies || [], thumbnail: item.thumbnail || "", media: item.media,
    isPublished: item.isPublished, order: item.order, downloadCount: item.downloadCount || 0,
    createdAt: item.createdAt, updatedAt: item.updatedAt,
  };
}

export function createWorkDownloadToken(workId, userId, { now = Date.now, secret = process.env.JWT_SECRET } = {}) {
  if (!secret) throw httpError(500, "La signature des téléchargements n’est pas configurée.");
  const payload = Buffer.from(JSON.stringify({ work: String(workId), user: String(userId), exp: Math.floor(now() / 1000) + 120 })).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyWorkDownloadToken(token, { now = Date.now, secret = process.env.JWT_SECRET } = {}) {
  if (!secret || typeof token !== "string") return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest();
  let supplied;
  try { supplied = Buffer.from(signature, "base64url"); } catch { return null; }
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!ID.test(decoded.work) || !ID.test(decoded.user) || !Number.isInteger(decoded.exp) || decoded.exp <= Math.floor(now() / 1000)) return null;
    return decoded;
  } catch { return null; }
}

export async function recordWorkDownload(work, user) {
  const userId = user?._id ?? user;
  await StudentWorkDownload.create({
    work: work._id, user: userId, workTitle: work.title, workKind: work.kind,
    reportType: work.reportType, userName: user?.name || "", userEmail: user?.email || "",
  });
  if (work.media?.provider === "upload") {
    return { type: "file", url: `/api/student-works/${work._id}/download-file?token=${encodeURIComponent(createWorkDownloadToken(work._id, userId))}` };
  }
  const drive = normalizedDriveSource(work.media?.driveUrl);
  const url = drive.isDocs && drive.docType
    ? `https://docs.google.com/${drive.docType}/d/${drive.id}/export/${drive.docType === "presentation" ? "pdf" : "?format=pdf"}`
    : `https://drive.google.com/uc?export=download&id=${encodeURIComponent(drive.id)}`;
  return { type: "external", url: url.replace("export/?format=pdf", "export?format=pdf") };
}

export async function isWorkFileReferenced(reference, exceptId) {
  const query = { "media.file": reference };
  if (exceptId) query._id = { $ne: exceptId };
  return StudentWork.exists(query);
}

export { ID as STUDENT_WORK_OBJECT_ID, FILE_REF as STUDENT_WORK_FILE_REF, TYPES as STUDENT_WORK_KINDS };
