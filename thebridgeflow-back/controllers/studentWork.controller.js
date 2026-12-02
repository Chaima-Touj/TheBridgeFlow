import path from "node:path";
import StudentWork from "../models/studentWork.model.js";
import StudentWorkDownload from "../models/studentWorkDownload.model.js";
import asyncHandler from "../utils/asyncHandler.js";
import { forgetStoredImage } from "../services/storedImage.service.js";
import { mediaStore } from "../services/mediaUpload.service.js";
import { isWorkFileReferenced, prepareWork, recordWorkDownload, serializeAdminStudentWork, serializeStudentWork, STUDENT_WORK_KINDS, STUDENT_WORK_OBJECT_ID, STUDENT_WORK_FILE_REF, verifyWorkDownloadToken } from "../services/studentWork.service.js";
import { reorderByKey } from "../utils/testimonialOrder.js";
import { sanitizePages } from "../utils/reportExtraction.js";
import { extractReportFields } from "../services/reportExtraction.service.js";

const notFound = () => Object.assign(new Error("Document introuvable."), { statusCode: 404 });
const validateId = (id) => {
  if (!STUDENT_WORK_OBJECT_ID.test(String(id || ""))) throw Object.assign(new Error("Identifiant invalide."), { statusCode: 400 });
};

function sendInlineFile(req, res, work) {
  if (!STUDENT_WORK_FILE_REF.test(String(work?.media?.file || ""))) throw notFound();
  const file = mediaStore.storedWorkPath(work.media.file);
  const mimeType = work.media.mimeType || "application/octet-stream";
  res.set({
    "Content-Type": mimeType,
    "Content-Disposition": "inline",
    "Cache-Control": "public, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Accept-Ranges": "bytes",
  });
  res.sendFile(file, (error) => {
    if (error && !res.headersSent) res.status(error.statusCode || 404).end();
  });
}

export const listStudentWorks = asyncHandler(async (req, res) => {
  const { kind, reportType } = req.query;
  if (!STUDENT_WORK_KINDS.has(kind)) return res.status(400).json({ message: "Le type de document est invalide." });
  const query = { kind, isPublished: true };
  if (kind === "report" && reportType) {
    if (!["stage", "pfe"].includes(reportType)) return res.status(400).json({ message: "Le type de rapport est invalide." });
    query.reportType = reportType;
  }
  const items = await StudentWork.find(query).sort({ order: 1, createdAt: -1 }).lean();
  res.json({ items: items.map(serializeStudentWork) });
});

export const getStudentWork = asyncHandler(async (req, res) => {
  validateId(req.params.id);
  const work = await StudentWork.findOne({ _id: req.params.id, isPublished: true }).lean();
  if (!work) throw notFound();
  res.json(serializeStudentWork(work));
});

export const getStudentWorkFile = asyncHandler(async (req, res) => {
  validateId(req.params.id);
  const work = await StudentWork.findOne({ _id: req.params.id, isPublished: true }).select("media").lean();
  if (!work || work.media?.provider !== "upload") throw notFound();
  sendInlineFile(req, res, work);
});

export const requestStudentWorkDownload = asyncHandler(async (req, res) => {
  validateId(req.params.id);
  const work = await StudentWork.findOne({ _id: req.params.id, kind: "report", isPublished: true }).lean();
  if (!work) throw notFound();
  res.status(201).json(await recordWorkDownload(work, req.user));
});

export const downloadStudentWorkFile = asyncHandler(async (req, res) => {
  const token = verifyWorkDownloadToken(req.query.token);
  if (!token || token.work !== req.params.id) return res.status(403).json({ message: "Le lien de téléchargement a expiré ou n’est pas valide." });
  const work = await StudentWork.findOne({ _id: token.work, kind: "report", isPublished: true }).select("title media").lean();
  if (!work || work.media?.provider !== "upload" || !STUDENT_WORK_FILE_REF.test(String(work.media.file || ""))) throw notFound();
  const file = mediaStore.storedWorkPath(work.media.file);
  const slug = (work.title || "rapport").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90) || "rapport";
  const extension = path.extname(work.media.file).toLowerCase();
  res.download(file, `${slug}${extension}`, { headers: { "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin" } }, (error) => {
    if (error && !res.headersSent) res.status(error.statusCode || 404).end();
  });
});

// POST /api/student-works/extract (admin) : champs proposés à partir du texte
// du PDF déposé (lu dans le navigateur). Le formulaire ne remplit que les
// champs vides ; l'admin vérifie avant de publier.
export const extractStudentWorkFields = asyncHandler(async (req, res) => {
  const { kind = "report", pages, titleCandidate = "" } = req.body || {};
  if (!STUDENT_WORK_KINDS.has(kind)) return res.status(400).json({ message: "Le type de document est invalide." });
  const cleanPages = sanitizePages(pages);
  if (!cleanPages) return res.status(422).json({ message: "Aucun texte lisible dans ce PDF (document scanné ?) : remplissez les champs à la main." });
  const title = typeof titleCandidate === "string" ? titleCandidate.slice(0, 500) : "";
  res.json(await extractReportFields(cleanPages, { kind, titleCandidate: title }));
});

export const listAdminStudentWorks = asyncHandler(async (req, res) => {
  const kind = req.query.kind;
  if (kind && !STUDENT_WORK_KINDS.has(kind)) return res.status(400).json({ message: "Le type de document est invalide." });
  const query = kind ? { kind } : {};
  const [items, counts] = await Promise.all([
    StudentWork.find(query).sort({ order: 1, createdAt: -1 }).lean(),
    StudentWorkDownload.aggregate([
      { $group: { _id: "$work", count: { $sum: 1 } } },
    ]),
  ]);
  const countById = new Map(counts.map((entry) => [String(entry._id), entry.count]));
  res.json({ items: items.map((item) => serializeAdminStudentWork({ ...item, downloadCount: countById.get(String(item._id)) || 0 })) });
});

export const createStudentWork = asyncHandler(async (req, res) => {
  const data = await prepareWork(req.body, { userId: req.user._id });
  const work = await StudentWork.create(data);
  forgetStoredImage("work", work._id);
  res.status(201).json(serializeAdminStudentWork(work));
});

export const updateStudentWork = asyncHandler(async (req, res) => {
  validateId(req.params.id);
  const current = await StudentWork.findById(req.params.id);
  if (!current) throw notFound();
  const oldFile = current.media?.file;
  const data = await prepareWork(req.body, { current, userId: req.user._id });
  Object.assign(current, data);
  await current.save();
  forgetStoredImage("work", current._id);
  if (oldFile && oldFile !== current.media?.file && !(await isWorkFileReferenced(oldFile, current._id))) await mediaStore.removeStoredWork(oldFile);
  res.json(serializeAdminStudentWork(current));
});

export const deleteStudentWork = asyncHandler(async (req, res) => {
  validateId(req.params.id);
  const work = await StudentWork.findByIdAndDelete(req.params.id);
  if (!work) throw notFound();
  forgetStoredImage("work", work._id);
  if (work.media?.file && !(await isWorkFileReferenced(work.media.file))) await mediaStore.removeStoredWork(work.media.file);
  res.json({ success: true });
});

export const reorderStudentWorks = asyncHandler(async (req, res) => {
  const { kind, ids } = req.body || {};
  if (!STUDENT_WORK_KINDS.has(kind)) return res.status(400).json({ message: "Le type de document est invalide." });
  const works = await StudentWork.find({ kind }).sort({ order: 1, createdAt: -1 }).lean();
  const ordered = reorderByKey(works, ids, (work) => String(work._id), "L’ordre des documents est invalide.");
  await Promise.all(ordered.map((work, order) => StudentWork.updateOne({ _id: work._id }, { $set: { order } })));
  res.json({ success: true });
});

export const listStudentWorkDownloads = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const query = {};
  if (req.query.work) {
    validateId(req.query.work);
    query.work = req.query.work;
  }
  const [items, total] = await Promise.all([
    StudentWorkDownload.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("user", "name email").populate("work", "title kind reportType").lean(),
    StudentWorkDownload.countDocuments(query),
  ]);
  res.json({
    items: items.map((entry) => ({
      ...entry,
      user: entry.user || { name: entry.userName, email: entry.userEmail },
      work: entry.work || (entry.workTitle ? { title: entry.workTitle, kind: entry.workKind, reportType: entry.reportType } : null),
    })),
    total, page, pages: Math.ceil(total / limit),
  });
});
