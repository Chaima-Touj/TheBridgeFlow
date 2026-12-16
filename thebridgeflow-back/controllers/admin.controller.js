import crypto            from "crypto";
import User             from "../models/users.model.js";
import Offer            from "../models/offers.model.js";
import Formation        from "../models/formation.model.js";
import Enrollment        from "../models/enrollment.model.js";
import EnrollmentRequest from "../models/enrollmentRequest.model.js";
import Application       from "../models/applications.model.js";
import Interview         from "../models/interview.model.js";
import Conversation      from "../models/conversation.model.js";
import FollowUpTask      from "../models/followUpTask.model.js";
import PfePackRegistration from "../models/pfePackRegistration.model.js";
import EventParticipationRequest from "../models/eventParticipationRequest.model.js";
import EventRegistration from "../models/eventRegistration.model.js";
import PageVisit        from "../models/pageVisit.model.js";
import VideoView        from "../models/videoView.model.js";
import asyncHandler      from "../utils/asyncHandler.js";
import emailService      from "../services/email.service.js";

const USER_SELECT = "-password -verifyCode -verifyCodeExpires";
const ASSIGNABLE_ROLES = ["étudiant", "admin"];

// Mot de passe temporaire lisible (évite les caractères ambigus 0/O/1/l)
const generateTempPassword = () => {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.randomFillSync(new Uint8Array(12)))
    .map((b) => chars[b % chars.length])
    .join("");
};

/* ── GET /api/admin/dashboard-stats ───────────────────────────────────────────
   Agrégats pour la page Tableau de bord admin.                                */
export const getDashboardStats = asyncHandler(async (req, res) => {
  const [
    totalStudents,
    totalFormations,
    pendingRequests,
    activeEnrollments,
    enrollmentsByMonth,
    formationsByLevel,
  ] = await Promise.all([
    User.countDocuments({ role: "étudiant", isVerified: true, isActive: true }),
    Formation.countDocuments({}),
    EnrollmentRequest.countDocuments({ status: "en_attente" }),
    Enrollment.countDocuments({ overallStatus: "in_progress" }),

    // Évolution des inscriptions par mois (line chart)
    Enrollment.aggregate([
      {
        $group: {
          _id:   { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, month: "$_id", count: 1 } },
    ]),

    // Répartition des formations par niveau (donut chart).
    // Note : Formation n'a pas de champ "domain"/"catégorie" — "level" est le
    // seul champ catégoriel existant, utilisé ici comme meilleur proxy disponible.
    Formation.aggregate([
      { $group: { _id: "$level", count: { $sum: 1 } } },
      { $project: { _id: 0, level: "$_id", count: 1 } },
    ]),
  ]);

  res.json({
    totalStudents,
    totalFormations,
    pendingRequests,
    activeEnrollments,
    enrollmentsByMonth,
    formationsByLevel,
  });
});

/* ── GET /api/admin/stats ─────────────────────────────────────────────────────
   Statistiques avancées pour la page Statistiques dédiée — au-delà des
   compteurs déjà affichés sur le Tableau de bord : pipeline demandes vs
   inscriptions dans le temps, répartition par formation, taux de conversion.  */
export const getAdvancedStats = asyncHandler(async (req, res) => {
  const now           = new Date();
  const sevenDaysAgo   = new Date(now - 7  * 24 * 60 * 60 * 1000);
  const fourteenDaysAgo = new Date(now - 14 * 24 * 60 * 60 * 1000);

  const [
    enrollmentsByMonthRaw,
    requestsByMonthRaw,
    enrollmentsByFormationRaw,
    requestsByStatusRaw,
    requestsThisWeek,
    requestsPrevWeek,
  ] = await Promise.all([
    Enrollment.aggregate([
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
    ]),
    EnrollmentRequest.aggregate([
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
    ]),
    Enrollment.aggregate([
      { $group: { _id: "$formation", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
      { $lookup: { from: "formations", localField: "_id", foreignField: "_id", as: "formation" } },
      { $unwind: "$formation" },
      { $project: { _id: 0, title: "$formation.title", count: 1 } },
    ]),
    EnrollmentRequest.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    // Tendance réelle de statTotalRequests (7 derniers jours vs 7 précédents),
    // via EnrollmentRequest.createdAt — remplace l'ancien badge mocké "+8%".
    EnrollmentRequest.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
    EnrollmentRequest.countDocuments({ createdAt: { $gte: fourteenDaysAgo, $lt: sevenDaysAgo } }),
  ]);

  // Fusionne les deux séries mensuelles (demandes / inscriptions) sur un même
  // axe de temps — les deux agrégations ci-dessus sont indépendantes (deux
  // collections distinctes), donc le rapprochement par mois se fait ici.
  const monthMap = new Map();
  for (const r of enrollmentsByMonthRaw) monthMap.set(r._id, { month: r._id, enrollments: r.count, requests: 0 });
  for (const r of requestsByMonthRaw) {
    const existing = monthMap.get(r._id);
    if (existing) existing.requests = r.count;
    else monthMap.set(r._id, { month: r._id, enrollments: 0, requests: r.count });
  }
  const pipelineByMonth = [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month));

  const requestsByStatus = { en_attente: 0, "acceptée": 0, "refusée": 0 };
  for (const s of requestsByStatusRaw) requestsByStatus[s._id] = s.count;
  const totalRequests = requestsByStatus.en_attente + requestsByStatus["acceptée"] + requestsByStatus["refusée"];
  // Global, sur tout l'historique disponible — pas de fenêtre glissante ni de
  // cohorte : le taux de conversion reste une mesure cumulative simple.
  const conversionRate = totalRequests > 0 ? Math.round((requestsByStatus["acceptée"] / totalRequests) * 100) : 0;

  // requestsPrevWeek === 0 rend un delta en % non significatif (division par
  // zéro ou "infini") — signalé explicitement via pct: null plutôt que deviné.
  let requestsTrendPct = null;
  let requestsTrendDirection = "neutral";
  if (requestsPrevWeek > 0) {
    requestsTrendPct = Math.round(((requestsThisWeek - requestsPrevWeek) / requestsPrevWeek) * 100);
    requestsTrendDirection = requestsTrendPct > 0 ? "up" : requestsTrendPct < 0 ? "down" : "neutral";
  } else if (requestsThisWeek > 0) {
    requestsTrendDirection = "up"; // activité nouvelle sans référence la semaine précédente
  }

  res.json({
    pipelineByMonth,
    enrollmentsByFormation: enrollmentsByFormationRaw,
    requestsByStatus,
    totalRequests,
    conversionRate,
    totalRequestsTrend: { pct: requestsTrendPct, direction: requestsTrendDirection },
  });
});

/* ── GET /api/admin/top-offers — 10 offres les plus consultées ─────────────── */
export const getTopOffers = asyncHandler(async (req, res) => {
  const offers = await Offer.find().sort({ views: -1 }).limit(10).lean();
  res.json({ offers });
});

/* ── GET /api/admin/top-formations — 10 formations les plus consultées ────── */
export const getTopFormations = asyncHandler(async (req, res) => {
  const formations = await Formation.find().sort({ views: -1 }).limit(10).lean();
  res.json({ formations });
});

/* ── GET /api/admin/visits-by-day — visites/jour sur les 30 derniers jours ──── */
export const getVisitsByDay = asyncHandler(async (req, res) => {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const visits = await PageVisit.aggregate([
    { $match: { timestamp: { $gte: thirtyDaysAgo } } },
    {
      $group: {
        _id:   { $dateToString: { format: "%Y-%m-%d", date: "$timestamp" } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, date: "$_id", count: 1 } },
  ]);
  res.json({ visits });
});

/* ── GET /api/admin/top-videos — 15 vidéos les plus regardées ─────────────── */
export const getTopVideos = asyncHandler(async (req, res) => {
  const videos = await VideoView.aggregate([
    {
      $group: {
        _id:   "$videoIdentifier",
        count: { $sum: 1 },
        label: { $last: "$videoLabel" },
      },
    },
    { $sort: { count: -1 } },
    { $limit: 15 },
    {
      $project: {
        _id:      0,
        videoId:  "$_id",
        videoLabel: "$label",
        count: 1,
      },
    },
  ]);

  res.json({ videos });
});

/* ── GET /api/admin/top-pages — 15 pages les plus visitées ──────────────────── */
export const getTopPages = asyncHandler(async (req, res) => {
  const pages = await PageVisit.aggregate([
    {
      $group: {
        _id:   "$path",
        count: { $sum: 1 },
      },
    },
    { $sort: { count: -1 } },
    { $limit: 15 },
    {
      $project: {
        _id:   0,
        path:  "$_id",
        count: 1,
      },
    },
  ]);

  res.json({ pages });
});

/* ── GET /api/admin/online-count — utilisateurs actifs depuis moins de 2 min ── */
export const getOnlineCount = asyncHandler(async (req, res) => {
  const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
  const count = await User.countDocuments({ lastActiveAt: { $gte: twoMinutesAgo } });
  res.json({ online: count });
});

/* ── POST /api/admin/users — créer un utilisateur (réservé à l'admin) ─────────
   Contrairement à l'inscription publique (register), tous les rôles sont
   autorisés et le compte est immédiatement vérifié : l'admin vouche pour le
   compte, pas besoin du flux de vérification par code.                       */
export const createUser = asyncHandler(async (req, res) => {
  const { name, email, password, role } = req.body;

  if (!name || !email) {
    const err = new Error("Nom et email requis.");
    err.statusCode = 400;
    throw err;
  }

  if (!ASSIGNABLE_ROLES.includes(role)) {
    const err = new Error(`Rôle invalide. Attendu : ${ASSIGNABLE_ROLES.join(", ")}.`);
    err.statusCode = 400;
    throw err;
  }

  if (password && password.length < 6) {
    const err = new Error("Le mot de passe doit contenir au moins 6 caractères.");
    err.statusCode = 400;
    throw err;
  }

  const existing = await User.findOne({ email });
  if (existing) {
    const err = new Error("Email déjà utilisé.");
    err.statusCode = 409;
    throw err;
  }

  const generatedPassword = password ? null : generateTempPassword();
  const verificationCode = String(crypto.randomInt(100000, 1000000));

  const user = await User.create({
    name,
    email,
    password: password || generatedPassword,
    role,
    isVerified: false,
    isActive: false,
    verifyCode: verificationCode,
    verifyCodeExpires: new Date(Date.now() + 15 * 60 * 1000),
  });

  console.log(`📝 Utilisateur créé par l'admin : ${user.name} (${user.email}) — rôle: ${user.role}`);

  const verificationEmailResult = await emailService.sendVerifyCode(user.email, {
    name: user.name,
    code: verificationCode,
  });
  if (!verificationEmailResult.success) {
    console.error(`⚠️  Code de vérification non envoyé à ${user.email} : ${verificationEmailResult.error}`);
  }

  const safeUser = await User.findById(user._id).select(USER_SELECT).lean();
  res.status(201).json({
    user: safeUser,
    generatedPassword,
    emailSent: false,
    verificationEmailSent: verificationEmailResult.success,
  });
});

/* ── GET /api/admin/users ──────────────────────────────────────────────────────
   Liste complète — pas de pagination serveur, même choix que getAllFormations :
   le volume actuel ne le justifie pas, le tri/filtre/pagination se fait côté
   client (cohérent avec AdminFormations.jsx).                                 */
export const getUsers = asyncHandler(async (req, res) => {
  // Répare aussi les anciens comptes qui étaient marqués actifs avant la
  // vérification obligatoire de l'adresse email.
  await User.updateMany(
    { role: "étudiant", isVerified: { $ne: true }, isActive: true },
    { $set: { isActive: false } }
  );
  const users = await User.find()
    .select(USER_SELECT)
    .sort({ createdAt: -1 })
    .lean();
  res.json(users);
});

/* ── GET /api/admin/users/:id ──────────────────────────────────────────────── */
export const getUserById = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select(USER_SELECT).lean();
  if (!user) {
    const err = new Error("Utilisateur introuvable.");
    err.statusCode = 404;
    throw err;
  }

  const activities = [];
  if (user.role === "étudiant") {
    const email = typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
    const [
      applications,
      trainingRequests,
      enrollments,
      pfeRegistrations,
      eventRequests,
      eventRegistrations,
      interviews,
      followUpTasks,
    ] = await Promise.all([
      Application.find({ studentId: user._id })
        .select("offerId status createdAt updatedAt")
        .populate("offerId", "title")
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean(),
      EnrollmentRequest.find({ student: user._id })
        .select("formation mode message status createdAt updatedAt")
        .populate("formation", "title")
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean(),
      Enrollment.find({ student: user._id })
        .select("formation overallStatus weekProgress createdAt updatedAt")
        .populate("formation", "title")
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean(),
      email
        ? PfePackRegistration.find({ email })
          .select("program status contactNote callbackNote callbackAt statusUpdatedAt createdAt updatedAt")
          .sort({ updatedAt: -1, createdAt: -1 })
          .lean()
        : [],
      email
        ? EventParticipationRequest.find({ email })
          .select("source eventTitle eventStartsAt subject message status statusUpdatedAt createdAt updatedAt")
          .sort({ updatedAt: -1, createdAt: -1 })
          .lean()
        : [],
      EventRegistration.find({ student: user._id })
        .select("event status createdAt updatedAt")
        .populate("event", "title startsAt")
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean(),
      Interview.find({ studentId: user._id })
        .select("applicationId status scheduledAt mode createdAt updatedAt")
        .populate({
          path: "applicationId",
          select: "offerId",
          populate: { path: "offerId", select: "title" },
        })
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean(),
      FollowUpTask.find({ studentId: user._id })
        .select("type title description activityDate dueDate status createdAt updatedAt")
        .sort({ activityDate: -1, createdAt: -1 })
        .lean(),
    ]);

    const activityDate = (record) => record.statusUpdatedAt || record.updatedAt || record.createdAt || null;
    const refTitle = (reference) => reference && typeof reference === "object" ? reference.title || "" : "";

    activities.push(
      ...applications.map((record) => ({
        id: `application:${record._id}`,
        type: "application",
        title: refTitle(record.offerId),
        status: record.status,
        date: activityDate(record),
      })),
      ...trainingRequests.map((record) => ({
        id: `training-request:${record._id}`,
        type: "trainingRequest",
        title: refTitle(record.formation),
        status: record.status,
        mode: record.mode,
        description: record.message,
        date: activityDate(record),
      })),
      ...enrollments.map((record) => ({
        id: `enrollment:${record._id}`,
        type: "enrollment",
        title: refTitle(record.formation),
        status: record.overallStatus,
        completedWeeks: Array.isArray(record.weekProgress)
          ? record.weekProgress.filter((week) => week.status === "done").length
          : 0,
        totalWeeks: Array.isArray(record.weekProgress) ? record.weekProgress.length : 0,
        date: activityDate(record),
      })),
      ...pfeRegistrations.map((record) => ({
        id: `pfe-registration:${record._id}`,
        type: record.program === "summer-camp" ? "summerCamp" : "pfePack",
        status: record.status || "new",
        callbackAt: record.callbackAt || null,
        description: [record.contactNote, record.callbackNote].filter(Boolean).join(" · "),
        date: activityDate(record),
      })),
      ...eventRequests.map((record) => ({
        id: `event-request:${record._id}`,
        type: record.source === "contact" ? "contactMessage" : "eventRequest",
        title: record.eventTitle || record.subject || "",
        status: record.status,
        source: record.source,
        scheduledAt: record.eventStartsAt || null,
        description: record.message || "",
        date: activityDate(record),
      })),
      ...eventRegistrations.map((record) => ({
        id: `event-registration:${record._id}`,
        type: "eventRegistration",
        title: refTitle(record.event),
        status: record.status,
        scheduledAt: record.event?.startsAt || null,
        date: activityDate(record),
      })),
      ...interviews.map((record) => ({
        id: `interview:${record._id}`,
        type: "interview",
        title: refTitle(record.applicationId?.offerId),
        status: record.status,
        scheduledAt: record.scheduledAt || null,
        mode: record.mode,
        date: activityDate(record),
      })),
      ...followUpTasks.map((record) => ({
        id: `follow-up:${record._id}`,
        type: "followUp",
        title: record.title,
        status: record.status,
        description: record.description || "",
        dueDate: record.dueDate || null,
        date: record.activityDate || activityDate(record),
      }))
    );

    activities.sort((first, second) => (
      new Date(second.date || 0).getTime() - new Date(first.date || 0).getTime()
    ));
  }

  res.json({ user, activities });
});

/* ── PATCH /api/admin/users/:id/status — activer / désactiver ───────────────── */
export const updateUserStatus = asyncHandler(async (req, res) => {
  const { isActive } = req.body;
  if (typeof isActive !== "boolean") {
    const err = new Error("Le champ isActive doit être un booléen.");
    err.statusCode = 400;
    throw err;
  }

  if (!isActive && String(req.params.id) === String(req.user._id)) {
    const err = new Error("Vous ne pouvez pas désactiver votre propre compte.");
    err.statusCode = 400;
    throw err;
  }

  if (isActive && !(await User.exists({ _id: req.params.id, isVerified: true }))) {
    const err = new Error("L'adresse email doit être vérifiée avant l'activation du compte.");
    err.statusCode = 409;
    throw err;
  }

  const user = await User.findByIdAndUpdate(
    req.params.id,
    { isActive },
    { new: true, runValidators: true }
  ).select(USER_SELECT);

  if (!user) {
    const err = new Error("Utilisateur introuvable.");
    err.statusCode = 404;
    throw err;
  }

  res.json({ message: isActive ? "Compte activé." : "Compte désactivé.", user });
});

/* ── PATCH /api/admin/users/:id/role — changer le rôle ───────────────────────── */
export const updateUserRole = asyncHandler(async (req, res) => {
  const { role } = req.body;
  if (!ASSIGNABLE_ROLES.includes(role)) {
    const err = new Error(`Rôle invalide. Attendu : ${ASSIGNABLE_ROLES.join(", ")}.`);
    err.statusCode = 400;
    throw err;
  }

  if (role !== "admin" && String(req.params.id) === String(req.user._id)) {
    const err = new Error("Vous ne pouvez pas retirer votre propre rôle admin.");
    err.statusCode = 400;
    throw err;
  }

  const user = await User.findByIdAndUpdate(
    req.params.id,
    { role },
    { new: true, runValidators: true }
  ).select(USER_SELECT);

  if (!user) {
    const err = new Error("Utilisateur introuvable.");
    err.statusCode = 404;
    throw err;
  }

  res.json({ message: "Rôle mis à jour.", user });
});

/* ── DELETE /api/admin/users/:id ───────────────────────────────────────────────
   Même garde-fou que deleteFormation : bloque (409) si des données liées
   existent, plutôt que de supprimer en cascade silencieusement.               */
export const deleteUser = asyncHandler(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) {
    const err = new Error("Vous ne pouvez pas supprimer votre propre compte depuis cette page.");
    err.statusCode = 400;
    throw err;
  }

  const user = await User.findById(req.params.id);
  if (!user) {
    const err = new Error("Utilisateur introuvable.");
    err.statusCode = 404;
    throw err;
  }

  const [applicationCount, interviewCount, conversationCount, followUpTaskCount] = await Promise.all([
    Application.countDocuments({ studentId: user._id }),
    Interview.countDocuments({ $or: [{ studentId: user._id }, { companyId: user._id }] }),
    Conversation.countDocuments({ participants: user._id }),
    // Étudiant suivi OU administrateur auteur/éditeur de tâches : l'historique
    // partagé doit garder ses auteurs et rester gérable.
    FollowUpTask.countDocuments({ $or: [{ studentId: user._id }, { createdBy: user._id }, { updatedBy: user._id }, { completedBy: user._id }] }),
  ]);

  if (applicationCount > 0 || interviewCount > 0 || conversationCount > 0 || followUpTaskCount > 0) {
    const parts = [];
    if (applicationCount > 0)  parts.push(`${applicationCount} candidature(s)`);
    if (interviewCount > 0)    parts.push(`${interviewCount} entretien(s)`);
    if (conversationCount > 0) parts.push(`${conversationCount} conversation(s)`);
    if (followUpTaskCount > 0) parts.push(`${followUpTaskCount} tâche(s) de suivi`);
    const err = new Error(`Impossible de supprimer : ${parts.join(", ")} lié(s) à ce compte.`);
    err.statusCode = 409;
    throw err;
  }

  await user.deleteOne();
  res.json({ message: "Utilisateur supprimé.", id: user._id });
});
