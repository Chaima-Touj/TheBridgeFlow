import User from "../models/users.model.js";
import { normalizeTunisianPhone } from "../utils/tunisianPhone.js";

export async function getWhatsAppAnnouncementRecipients() {
  const students = await User.find({
    role: "étudiant",
    isVerified: true,
    isActive: true,
    whatsappAnnouncementsOptIn: true,
  }).select("name phone").sort({ name: 1 }).lean();

  return students.flatMap((student) => {
    const phone = normalizeTunisianPhone(student.phone || "");
    return phone ? [{ _id: student._id, name: student.name, phone }] : [];
  });
}
