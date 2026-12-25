import asyncHandler from "../utils/asyncHandler.js";
import {
  countUnreadWhatsAppConversations,
  getWhatsAppConversation as readWhatsAppConversation,
  getWhatsAppConversationMessages as readWhatsAppConversationMessages,
  linkWhatsAppConversation as linkConversation,
  listWhatsAppConversations as readWhatsAppConversations,
  markWhatsAppConversationRead as markConversationRead,
  searchWhatsAppStudents as findStudents,
  sendWhatsAppConversationTemplate as sendTemplate,
  sendWhatsAppConversationText as sendText,
  unlinkWhatsAppConversation as unlinkConversation,
} from "../services/whatsappInbox.service.js";
import { listWhatsAppTemplates as readWhatsAppTemplates } from "../services/whatsappTemplates.service.js";

/* ── Messagerie WhatsApp de l'admin (« Conversations ») ──────────────────────
   Routes admin (router.use(protect, authorize("admin")) dans
   routes/whatsapp.routes.js). Les erreurs métier répondent
   { code, message, ...détails } (ex. missing, nextSlotAt) ; les autres
   passent par le gestionnaire d'erreurs commun. */

function query(value) {
  if (Array.isArray(value)) return value.length ? String(value[0]) : undefined;
  return value === undefined ? undefined : String(value);
}

function inboxHandler(handler) {
  return asyncHandler(async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      if (error?.payload && Number.isInteger(error.statusCode) && !res.headersSent) {
        return res.status(error.statusCode).json(error.payload);
      }
      throw error;
    }
  });
}

// Réponse d'un envoi : 201 nouveau message, 200 clientId déjà utilisé.
function sendResult(res, result) {
  res.status(result.statusCode).json({ message: result.message, windowClosed: result.windowClosed });
}

// GET /api/whatsapp/conversations?filter=all|unread|unknown|unsubscribed&q=&page=&limit=
export const listWhatsAppConversations = inboxHandler(async (req, res) => {
  res.json(await readWhatsAppConversations({
    filter: query(req.query.filter) || "all",
    q: query(req.query.q) || "",
    page: query(req.query.page),
    limit: query(req.query.limit),
  }));
});

// GET /api/whatsapp/unread-count — badge du menu.
export const getWhatsAppUnreadCount = inboxHandler(async (req, res) => {
  res.json({ unreadConversations: await countUnreadWhatsAppConversations() });
});

// GET /api/whatsapp/conversations/:phone
export const getWhatsAppConversation = inboxHandler(async (req, res) => {
  res.json(await readWhatsAppConversation(req.params.phone));
});

// GET /api/whatsapp/conversations/:phone/messages?before=<ISO>&limit=50 | ?since=<ISO>
export const getWhatsAppConversationMessages = inboxHandler(async (req, res) => {
  res.json(await readWhatsAppConversationMessages(req.params.phone, {
    before: query(req.query.before),
    since: query(req.query.since),
    limit: query(req.query.limit),
  }));
});

// POST /api/whatsapp/conversations/:phone/messages { text, clientId }
export const sendWhatsAppConversationMessage = inboxHandler(async (req, res) => {
  sendResult(res, await sendText({
    phone: req.params.phone,
    text: req.body?.text,
    clientId: req.body?.clientId,
    admin: req.user,
  }));
});

// GET /api/whatsapp/templates[?refresh=1]
export const listWhatsAppTemplates = inboxHandler(async (req, res) => {
  const refresh = ["1", "true"].includes(query(req.query.refresh) || "");
  res.json(await readWhatsAppTemplates({ refresh }));
});

// POST /api/whatsapp/conversations/:phone/template { name, language, variables, clientId }
export const sendWhatsAppConversationTemplate = inboxHandler(async (req, res) => {
  sendResult(res, await sendTemplate({
    phone: req.params.phone,
    name: req.body?.name,
    language: req.body?.language,
    variables: req.body?.variables,
    clientId: req.body?.clientId,
    admin: req.user,
  }));
});

// POST /api/whatsapp/conversations/:phone/read
export const markWhatsAppConversationRead = inboxHandler(async (req, res) => {
  res.json(await markConversationRead(req.params.phone, req.user));
});

// GET /api/whatsapp/students?q= — liaison d'un numéro inconnu.
export const searchWhatsAppStudents = inboxHandler(async (req, res) => {
  res.json(await findStudents(query(req.query.q) || ""));
});

// POST /api/whatsapp/conversations/:phone/link { studentId }
export const linkWhatsAppConversation = inboxHandler(async (req, res) => {
  res.json(await linkConversation(req.params.phone, req.body?.studentId, req.user));
});

// DELETE /api/whatsapp/conversations/:phone/link
export const unlinkWhatsAppConversation = inboxHandler(async (req, res) => {
  res.json(await unlinkConversation(req.params.phone));
});
