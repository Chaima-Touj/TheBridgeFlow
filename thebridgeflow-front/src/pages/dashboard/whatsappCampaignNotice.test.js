import assert from "node:assert/strict";
import test from "node:test";
import { getWhatsAppCampaignNotices } from "./whatsappCampaignNotice.js";

const base = { recipients: 120, dailyLimit: 250, estimatedDays: 1, sendingEnabled: true, paused: false };

test("shows nothing while the preview is loading or within the daily limit", () => {
  assert.deepEqual(getWhatsAppCampaignNotices(null), []);
  assert.deepEqual(getWhatsAppCampaignNotices(base), []);
  assert.deepEqual(getWhatsAppCampaignNotices({ ...base, recipients: 250 }), []);
});

test("warns above 250 recipients that sending is spread over several days", () => {
  const notices = getWhatsAppCampaignNotices({ ...base, recipients: 600, estimatedDays: 3 });
  assert.deepEqual(notices, [{
    key: "whatsappDailyLimitWarning",
    values: { count: 600, limit: 250, days: 3 },
    tone: "warning",
  }]);
});

test("warns when messages already sent today push this campaign to tomorrow", () => {
  const [notice] = getWhatsAppCampaignNotices({ ...base, recipients: 100, estimatedDays: 2 });
  assert.equal(notice.key, "whatsappDailyLimitWarning");
  assert.equal(notice.values.days, 2);
});

test("tells the admin when the server will not send", () => {
  assert.equal(getWhatsAppCampaignNotices({ ...base, sendingEnabled: false })[0].key, "whatsappSendingDisabled");
  assert.equal(getWhatsAppCampaignNotices({ ...base, paused: true })[0].key, "whatsappSendingPaused");
});
