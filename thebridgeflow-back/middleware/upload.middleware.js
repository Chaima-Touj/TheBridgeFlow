import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Tailles maximales : une seule valeur par upload, utilisée par Multer ET par
// le message d'erreur (jamais de taille annoncée différente de la limite réelle).
const FIVE_MB = 5 * 1024 * 1024;
const TEN_MB = 10 * 1024 * 1024;

// Type de fichier refusé : erreur du client (400) et non 500 — sinon errorHandler
// remplacerait le message par l'erreur générique en production.
const fileTypeError = (message) => Object.assign(new Error(message), { statusCode: 400 });

// Ajoute la limite réelle (octets) à l'erreur Multer LIMIT_FILE_SIZE pour que
// errorHandler annonce la bonne taille maximale. Même signature (req, res, next)
// que le middleware Multer : les routes qui l'appellent directement ne changent pas.
export const withFileSizeLimit = (middleware, fileSize) => (req, res, next) =>
  middleware(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE" && error.limit === undefined) error.limit = fileSize;
    next(error);
  });

// ── CV upload (PDF/DOC/DOCX, 5 MB) ──────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, "../uploads"));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `cv-${unique}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  const allowed = [".pdf", ".doc", ".docx"];
  const ext = path.extname(file.originalname).toLowerCase();

  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(fileTypeError("Seuls les fichiers PDF, DOC et DOCX sont acceptés"));
  }
};

export const uploadCV = withFileSizeLimit(multer({
  storage,
  fileFilter,
  limits: { fileSize: FIVE_MB },
}).single("cv"), FIVE_MB);

// CV et lettre de motivation facultatifs pour une candidature, mêmes limites.
export const uploadApplicationFiles = withFileSizeLimit(multer({
  storage,
  fileFilter,
  limits: { fileSize: FIVE_MB, files: 2 },
}).fields([{ name: "cv", maxCount: 1 }, { name: "coverLetter", maxCount: 1 }]), FIVE_MB);

// ── Message file upload (PDF/DOC/DOCX/PNG/JPG, 10 MB) ───────────────────────
const messageStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, "../uploads"));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `msg-${unique}${ext}`);
  },
});

const messageFileFilter = (req, file, cb) => {
  const allowed = [".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg"];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(fileTypeError("Types acceptés : PDF, DOC, DOCX, PNG, JPG, JPEG"));
  }
};

export const uploadMessageFile = withFileSizeLimit(multer({
  storage: messageStorage,
  fileFilter: messageFileFilter,
  limits: { fileSize: TEN_MB },
}).single("file"), TEN_MB);

// ── News image upload (PNG/JPG/JPEG/WEBP, 5 MB) ─────────────────────────────
const newsImageStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, "../uploads"));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `news-${unique}${ext}`);
  },
});

const newsImageFileFilter = (req, file, cb) => {
  const allowed = [".png", ".jpg", ".jpeg", ".webp"];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(fileTypeError("Seuls les fichiers PNG, JPG, JPEG et WEBP sont acceptés"));
  }
};

// .single("image") n'échoue pas si aucun fichier n'est envoyé — utilisé tel
// quel en modification pour permettre de garder l'image existante.
export const uploadNewsImage = withFileSizeLimit(multer({
  storage: newsImageStorage,
  fileFilter: newsImageFileFilter,
  limits: { fileSize: FIVE_MB },
}).single("image"), FIVE_MB);

// ── Formation video thumbnail upload (PNG/JPG/JPEG/WEBP, 5 MB) ──────────────
const videoThumbnailStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, "../uploads"));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `video-thumb-${unique}${ext}`);
  },
});

const videoThumbnailFileFilter = (req, file, cb) => {
  const allowed = [".png", ".jpg", ".jpeg", ".webp"];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(fileTypeError("Seuls les fichiers PNG, JPG, JPEG et WEBP sont acceptés"));
  }
};

export const uploadVideoThumbnail = withFileSizeLimit(multer({
  storage: videoThumbnailStorage,
  fileFilter: videoThumbnailFileFilter,
  limits: { fileSize: FIVE_MB },
}).single("thumbnail"), FIVE_MB);
