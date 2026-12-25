import { createHmac, timingSafeEqual } from "node:crypto";

/* ── Désinscription des e-mails « nouvelle actualité » ─────────────────────
   Abonnés newsletter : jeton aléatoire déjà stocké (43 caractères base64url,
   voir newsletterToken.js).
   Étudiants : jeton signé, sans stockage — « s_ » + id du compte (24 hex) +
   HMAC-SHA256 tronqué (32 caractères base64url) dérivé de JWT_SECRET. Les deux
   formats ont des longueurs différentes (43 / 58) : aucune confusion possible.
   Les deux passent par la même page (/newsletter/unsubscribe/:token) et le
   même endpoint (POST /api/newsletter/unsubscribe/:token), qui sert aussi au
   désabonnement en un clic (RFC 8058, en-tête List-Unsubscribe-Post). */

const STUDENT_TOKEN_PATTERN = /^s_([a-f0-9]{24})([A-Za-z0-9_-]{32})$/;
const SUBSCRIBER_TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,50}$/;

function signingSecret(env) {
  const secret = env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is required to sign unsubscribe links.");
  return secret;
}

function studentSignature(userId, env) {
  return createHmac("sha256", signingSecret(env))
    .update(`news-email-unsubscribe:v1:${userId}`)
    .digest("base64url")
    .slice(0, 32);
}

export function createStudentUnsubscribeToken(userId, env = process.env) {
  const id = String(userId).toLowerCase();
  if (!/^[a-f0-9]{24}$/.test(id)) throw new TypeError("A valid account id is required.");
  return `s_${id}${studentSignature(id, env)}`;
}

export function isStudentUnsubscribeToken(token) {
  return typeof token === "string" && STUDENT_TOKEN_PATTERN.test(token);
}

export function isSubscriberUnsubscribeToken(token) {
  return typeof token === "string" && SUBSCRIBER_TOKEN_PATTERN.test(token);
}

/** Id du compte étudiant si la signature est valide, sinon null. */
export function readStudentUnsubscribeToken(token, env = process.env) {
  const match = typeof token === "string" ? STUDENT_TOKEN_PATTERN.exec(token) : null;
  if (!match) return null;
  const [, userId, signature] = match;
  const expected = Buffer.from(studentSignature(userId, env));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received) ? userId : null;
}

function clientBaseUrl(env) {
  return (env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
}

/** Page affichée par le lien « Se désabonner » de l'e-mail (confirmation par clic). */
export function unsubscribePageUrl(token, env = process.env) {
  return `${clientBaseUrl(env)}/newsletter/unsubscribe/${encodeURIComponent(token)}`;
}

/** Endpoint appelé directement par la messagerie (désabonnement en un clic). */
export function oneClickUnsubscribeUrl(token, env = process.env) {
  return `${clientBaseUrl(env)}/api/newsletter/unsubscribe/${encodeURIComponent(token)}`;
}

export function listUnsubscribeHeaders(token, env = process.env) {
  return {
    "List-Unsubscribe": `<${oneClickUnsubscribeUrl(token, env)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
