import dotenv from "dotenv";
dotenv.config();

import connectDB from "../config/db.js";
import User from "../models/users.model.js";

await connectDB();
const initialized = await User.updateMany(
  { role: "étudiant", whatsappOptIn: { $exists: false } },
  {
    $set: {
      whatsappOptIn: false,
      whatsappOptInAt: null,
      whatsappOptOutAt: null,
    },
    $unset: { whatsappAnnouncementsOptIn: 1 },
  },
);
const legacyPreferencesRemoved = await User.updateMany(
  { role: "étudiant", whatsappOptIn: { $exists: true }, whatsappAnnouncementsOptIn: { $exists: true } },
  { $unset: { whatsappAnnouncementsOptIn: 1 } },
);

console.log("[migration] WhatsApp consent reset to explicit opt-in:", {
  matched: initialized.matchedCount + legacyPreferencesRemoved.matchedCount,
  modified: initialized.modifiedCount + legacyPreferencesRemoved.modifiedCount,
});
process.exit(0);
