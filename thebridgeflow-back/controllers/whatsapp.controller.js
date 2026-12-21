import News from "../models/news.model.js";
import User from "../models/users.model.js";
import WhatsAppIncoming from "../models/whatsappIncoming.model.js";
import WhatsAppMessage from "../models/whatsappMessage.model.js";
import asyncHandler from "../utils/asyncHandler.js";
import { getWhatsAppRecipientCount } from "../services/whatsappCloud.service.js";

const ESTIMATED_COST_PER_MESSAGE_USD = 0.0225;
const DASHBOARD_LIMIT = 100;

export const getWhatsAppCampaignPreview = asyncHandler(async (req, res) => {
  const recipients = await getWhatsAppRecipientCount();
  res.json({
    recipients,
    estimatedCostUsd: Number((recipients * ESTIMATED_COST_PER_MESSAGE_USD).toFixed(4)),
    estimatedUnitCostUsd: ESTIMATED_COST_PER_MESSAGE_USD,
  });
});

export const getWhatsAppDashboard = asyncHandler(async (req, res) => {
  const [articles, counts, incoming, optedOut] = await Promise.all([
    News.find({ whatsappCampaignRequested: true })
      .select("_id title publishedAt whatsappCampaignQueuedAt")
      .sort({ publishedAt: -1 })
      .limit(DASHBOARD_LIMIT)
      .lean(),
    WhatsAppMessage.aggregate([
      { $group: { _id: { news: "$news", status: "$status" }, count: { $sum: 1 } } },
    ]),
    WhatsAppIncoming.find()
      .sort({ receivedAt: -1 })
      .limit(DASHBOARD_LIMIT)
      .populate("student", "name email")
      .lean(),
    User.find({ role: "étudiant", whatsappOptOutAt: { $ne: null } })
      .select("name phone whatsappOptOutAt")
      .sort({ whatsappOptOutAt: -1 })
      .limit(DASHBOARD_LIMIT)
      .lean(),
  ]);

  const byNews = new Map(articles.map((article) => [
    String(article._id),
    {
      ...article,
      counts: { pending: 0, sending: 0, sent: 0, delivered: 0, read: 0, failed: 0, skipped: 0 },
    },
  ]));
  for (const entry of counts) {
    const campaign = byNews.get(String(entry._id.news));
    if (campaign && Object.hasOwn(campaign.counts, entry._id.status)) {
      campaign.counts[entry._id.status] = entry.count;
    }
  }

  res.json({
    campaigns: [...byNews.values()],
    incoming,
    optedOut,
  });
});
