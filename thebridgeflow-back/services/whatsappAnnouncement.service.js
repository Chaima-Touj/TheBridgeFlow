import User from "../models/users.model.js";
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
