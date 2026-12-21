import crypto from "crypto";
import asyncHandler from "../utils/asyncHandler.js";
import { enqueueWhatsAppWebhook, processWhatsAppWebhookJobs } from "../services/whatsappCloud.service.js";
import { verifyWhatsAppWebhookSignature } from "../utils/whatsappWebhook.js";

function safeTokenMatch(received, expected) {
  if (typeof received !== "string" || typeof expected !== "string" || !expected) return false;
  const receivedBytes = Buffer.from(received);
  const expectedBytes = Buffer.from(expected);
  return receivedBytes.length === expectedBytes.length
    && crypto.timingSafeEqual(receivedBytes, expectedBytes);
}

export const verifyWhatsAppWebhook = (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && safeTokenMatch(token, process.env.WA_VERIFY_TOKEN) && typeof challenge === "string") {
    return res.status(200).type("text/plain").send(challenge);
  }
  return res.sendStatus(403);
};

export const receiveWhatsAppWebhook = asyncHandler(async (req, res) => {
  const rawBody = req.body;
  const signature = req.get("X-Hub-Signature-256");
  if (!verifyWhatsAppWebhookSignature(rawBody, signature, process.env.WA_APP_SECRET)) {
    return res.sendStatus(401);
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return res.sendStatus(400);
  }

  await enqueueWhatsAppWebhook(rawBody, payload);
  res.sendStatus(200);
  setImmediate(() => { void processWhatsAppWebhookJobs(); });
});
