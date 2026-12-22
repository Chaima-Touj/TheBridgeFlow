import User from "../models/users.model.js";
import WhatsAppMessage from "../models/whatsappMessage.model.js";
import { normalizeWhatsAppPhone } from "../utils/whatsappPhone.js";

export async function getWhatsAppAnnouncementRecipients() {
  const students = await User.find({
    role: "étudiant",
    isVerified: true,
    isActive: true,
    whatsappOptIn: true,
    $or: [{ whatsappOptOutAt: null }, { whatsappOptOutAt: { $exists: false } }],
  }).select("name phone").sort({ name: 1 }).lean();

  return students.flatMap((student) => {
    const phone = normalizeWhatsAppPhone(student.phone || "");
    return phone ? [{ _id: student._id, name: student.name, phone }] : [];
  });
}

export function buildWhatsAppNewsRecipient(student, eligibleStudentIds, messageStatusByStudent) {
  const id = String(student._id);
  const phone = normalizeWhatsAppPhone(student.phone || "");
  const messageStatus = messageStatusByStudent.get(id) || null;
  const isEligible = eligibleStudentIds.has(id);
  let ineligibleReason = null;

  if (messageStatus) ineligibleReason = "alreadyQueued";
  else if (!phone) ineligibleReason = "invalidPhone";
  else if (student.whatsappOptOutAt) ineligibleReason = "optedOut";
  else if (student.whatsappOptIn !== true) ineligibleReason = "consentRequired";
  else if (student.isVerified !== true) ineligibleReason = "accountUnverified";
  else if (student.isActive !== true) ineligibleReason = "accountInactive";

  return {
    _id: id,
    name: student.name,
    phone: phone || student.phone,
    eligible: isEligible && !messageStatus,
    ineligibleReason,
    messageStatus,
  };
}

export async function getWhatsAppNewsRecipients(newsId) {
  const [students, eligibleRecipients, messages] = await Promise.all([
    User.find({
      role: "étudiant",
      phone: { $exists: true, $type: "string", $nin: ["", null] },
    })
      .select("_id name phone whatsappOptIn whatsappOptOutAt isVerified isActive")
      .sort({ name: 1 })
      .lean(),
    getWhatsAppAnnouncementRecipients(),
    WhatsAppMessage.find({ news: newsId }).select("student status").lean(),
  ]);
  const eligibleStudentIds = new Set(eligibleRecipients.map((student) => String(student._id)));
  const messageStatusByStudent = new Map(
    messages.map((message) => [String(message.student), message.status]),
  );

  return students
    .filter((student) => String(student.phone || "").trim())
    .map((student) => buildWhatsAppNewsRecipient(student, eligibleStudentIds, messageStatusByStudent));
}

export async function queueWhatsAppAnnouncementForStudents(newsId, studentIds) {
  const uniqueStudentIds = [...new Set(studentIds.map(String))];
  const eligibleRecipients = await getWhatsAppAnnouncementRecipients();
  const selectedRecipients = eligibleRecipients.filter((student) => uniqueStudentIds.includes(String(student._id)));
  if (selectedRecipients.length !== uniqueStudentIds.length) {
    const error = new Error("One or more selected students are no longer eligible for WhatsApp.");
    error.statusCode = 409;
    throw error;
  }

  const now = new Date();
  const result = await WhatsAppMessage.bulkWrite(
    selectedRecipients.map((student) => ({
      updateOne: {
        filter: { news: newsId, student: student._id },
        update: {
          $setOnInsert: {
            news: newsId,
            student: student._id,
            recipientPhone: student.phone,
            status: "pending",
            nextAttemptAt: now,
          },
        },
        upsert: true,
      },
    })),
    { ordered: true },
  );
  const queued = result.upsertedCount || 0;
  return { selected: uniqueStudentIds.length, queued, alreadyQueued: uniqueStudentIds.length - queued };
}
