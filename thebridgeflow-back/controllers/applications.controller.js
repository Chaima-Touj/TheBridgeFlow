import Application from "../models/applications.model.js";
import Interview from "../models/interview.model.js";
import Offer from "../models/offers.model.js";
import User from "../models/users.model.js";
import asyncHandler from "../utils/asyncHandler.js";
import { notificationI18n, notifyAdmins, notifyUser } from "../services/notification.service.js";
import fs from "node:fs";

// POST /api/applications — réservé aux étudiants
export const createApplication = asyncHandler(async (req, res) => {
  if (req.user.role !== "étudiant") {
    const err = new Error("Seuls les étudiants peuvent postuler à une offre");
    err.statusCode = 403;
    throw err;
  }

  const { offerId } = req.body;
  const removeUploadedFiles = () => Object.values(req.files || {}).flat().forEach((file) => fs.unlink(file.path, () => {}));

  if (!offerId) {
    removeUploadedFiles();
    const err = new Error("offerId requis");
    err.statusCode = 400;
    throw err;
  }

  const existing = await Application.findOne({ offerId, studentId: req.user._id });
  if (existing) {
    removeUploadedFiles();
    const err = new Error("Tu as déjà postulé à cette offre");
    err.statusCode = 409;
    throw err;
  }

  const offer = await Offer.findById(offerId);
  if (!offer) {
    removeUploadedFiles();
    const err = new Error("Offre non trouvée");
    err.statusCode = 404;
    throw err;
  }

  const cvFile = req.files?.cv?.[0];
  const coverLetterFile = req.files?.coverLetter?.[0];

  // CV obligatoire : le fichier joint, sinon le CV du profil. La lettre de
  // motivation reste facultative.
  const profileCvUrl = req.user.cv?.fileUrl || "";
  if (!cvFile && !profileCvUrl) {
    removeUploadedFiles();
    const err = new Error("Le CV est obligatoire pour postuler. Joignez un CV ou ajoutez-en un à votre profil.");
    err.statusCode = 400;
    throw err;
  }
  const cvUrl = cvFile ? `/uploads/${cvFile.filename}` : profileCvUrl;

  const application = await Application.create({
    offerId,
    studentId: req.user._id,
    coverLetter: "",
    coverLetterUrl: coverLetterFile ? `/uploads/${coverLetterFile.filename}` : "",
    coverLetterName: coverLetterFile?.originalname || "",
    cvUrl,
  });

  // Premier CV de l'étudiant : on l'enregistre aussi dans son profil pour ses
  // prochaines candidatures, sans jamais écraser un CV de profil existant.
  // Un échec ici ne doit pas faire échouer la candidature déjà créée.
  let profileCvSaved = false;
  if (cvFile && !profileCvUrl) {
    try {
      const result = await User.updateOne(
        { _id: req.user._id, "cv.fileUrl": { $in: ["", null] } },
        { $set: { cv: {
          fileName: cvFile.originalname,
          fileUrl: `${req.protocol}://${req.get("host")}/uploads/${cvFile.filename}`,
        } } },
      );
      profileCvSaved = result.modifiedCount > 0;
    } catch (error) {
      console.error("[applications] Impossible d'enregistrer le CV dans le profil", { message: error.message });
    }
  }

  const studentNotification = {
    title: "Candidature envoyée",
    message: `Votre candidature pour l'offre "${offer.title}" a bien été transmise.`,
    type: "success",
    link: "/dashboard/student/applications",
    i18n: notificationI18n("applicationSent", { offerTitle: offer.title }),
  };
  await notifyUser({
    userId: req.user._id,
    email: req.user.email,
    notification: studentNotification,
    emailMethod: "sendApplicationSent",
    emailData: {
      studentName: req.user.name,
      offerTitle: offer.title,
      companyName: offer.companyName,
    },
  });

  // Administrateurs : notification dans le tableau de bord uniquement, plus
  // d'email à chaque nouvelle candidature (sans emailMethod, aucun envoi).
  await notifyAdmins(() => ({
    notification: {
      title: "Nouvelle candidature",
      message: `${req.user.name} a postulé à l'offre "${offer.title}".`,
      type: "info",
      link: "/dashboard/admin/candidatures",
      i18n: notificationI18n("applicationNew", { studentName: req.user.name, offerTitle: offer.title }),
    },
  }));

  res.status(201).json({ application, profileCvSaved });
});

// GET /api/applications
export const getApplications = asyncHandler(async (req, res) => {
  const filter = {};

  if (req.user.role === "étudiant") filter.studentId = req.user._id;

  const applications = await Application.find(filter)
    .populate("offerId",   "title companyName location type companyId")
    .populate("studentId", req.user.role === "admin"
      ? "name email phone university specialty bio gender avatarUrl education experience skills languages socialLinks cv"
      : "name email university specialty")
    .sort({ createdAt: -1 })
    .lean();

  res.json({ count: applications.length, applications });
});

// GET /api/applications/:id
export const getApplication = asyncHandler(async (req, res) => {
  const studentFields = req.user.role === "admin"
    ? "name email phone university specialty bio gender avatarUrl education experience skills languages socialLinks cv"
    : "name email phone university specialty";
  const application = await Application.findById(req.params.id)
    .populate("offerId")
    .populate("studentId", studentFields);

  if (!application) {
    const err = new Error("Candidature non trouvée");
    err.statusCode = 404;
    throw err;
  }

  const isOwnerStudent = application.studentId._id.toString() === req.user._id.toString();

  if (!isOwnerStudent && req.user.role !== "admin") {
    const err = new Error("Vous n'êtes pas autorisé à consulter cette candidature");
    err.statusCode = 403;
    throw err;
  }

  res.json({ application });
});

// PUT /api/applications/:id/status — réservé à l'admin
export const updateStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  const validStatuses = ["en attente", "acceptée", "refusée", "en cours"];

  if (!validStatuses.includes(status)) {
    const err = new Error("Statut invalide");
    err.statusCode = 400;
    throw err;
  }

  const application = await Application.findById(req.params.id).populate("offerId");
  if (!application) {
    const err = new Error("Candidature non trouvée");
    err.statusCode = 404;
    throw err;
  }

  if (req.user.role !== "admin") {
    const err = new Error("Vous n'êtes pas autorisé à modifier cette candidature");
    err.statusCode = 403;
    throw err;
  }

  // Décision finale (acceptée/refusée) : réservée à l'issue d'un entretien déjà
  // proposé — on ne bascule plus directement depuis "en attente".
  if (["acceptée", "refusée"].includes(status) && application.status !== "en cours") {
    const err = new Error("Un entretien doit d'abord être proposé avant d'accepter ou de refuser cette candidature.");
    err.statusCode = 409;
    throw err;
  }

  if (
    ["acceptée", "refusée"].includes(status) &&
    !await Interview.exists({ applicationId: application._id })
  ) {
    const err = new Error("Aucun entretien enregistré pour cette candidature. Actualisez la page avant de prendre une décision.");
    err.statusCode = 409;
    throw err;
  }

  const previousStatus = application.status;
  if (previousStatus === status) return res.json({ application });

  const updatedApplication = await Application.findOneAndUpdate(
    { _id: application._id, status: previousStatus },
    { $set: { status } },
    { new: true }
  ).populate("offerId");
  if (!updatedApplication) {
    const err = new Error("La candidature a été modifiée par une autre action. Actualisez la page.");
    err.statusCode = 409;
    throw err;
  }

  // Notification in-app
  const statusMessages = {
    "acceptée": `Bonne nouvelle ! Ta candidature pour "${updatedApplication.offerId.title}" a été acceptée.`,
    "refusée":  `Ta candidature pour "${updatedApplication.offerId.title}" n'a pas été retenue cette fois.`,
    "en cours": `Ta candidature pour "${updatedApplication.offerId.title}" est en cours d'examen.`,
  };

  if (statusMessages[status]) {
    const student = await User.findById(updatedApplication.studentId).select("email name").lean();
    await notifyUser({
      userId: updatedApplication.studentId,
      email: student?.email,
      notification: {
        title: "Mise à jour de candidature",
        message: statusMessages[status],
        type: status === "acceptée" ? "success" : status === "refusée" ? "warning" : "info",
        link: "/dashboard/student/applications",
        i18n: notificationI18n("applicationStatus", { offerTitle: updatedApplication.offerId.title, status }),
      },
      ...(status !== "en attente" ? {
        emailMethod: "sendApplicationStatus",
        emailData: {
        studentName: student.name,
        offerTitle: updatedApplication.offerId.title,
        companyName: updatedApplication.offerId.companyName,
        status,
        },
      } : {}),
    });
  }

  res.json({ application: updatedApplication });
});
