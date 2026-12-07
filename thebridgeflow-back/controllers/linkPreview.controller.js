import asyncHandler from "../utils/asyncHandler.js";
import {
  buildLinkPreviewHtml, buildLlmsText, buildSeoHeadHtml, loadPreviewImage,
} from "../services/linkPreview.service.js";

/* Adresse demandée par le navigateur : en-tête X-Original-URI posé par le
   nginx du front (?path= pour un test manuel). Seul le chemin est utilisé. */
function requestedPath(req) {
  const header = req.get("x-original-uri");
  if (typeof header === "string" && header) return header;
  return typeof req.query.path === "string" ? req.query.path : "/";
}

/* Lecture en base impossible : 503, jamais mis en cache. Le nginx écrit alors
   ses valeurs par défaut (en-tête) ou sert index.html (robots). Une ligne de
   journal par minute au plus (l'en-tête est demandé à chaque page vue). */
const LOG_INTERVAL_MS = 60 * 1000;
const lastLogAt = new Map();

async function sendOr503(res, render, label) {
  try {
    return await render();
  } catch (error) {
    const now = Date.now();
    if (now - (lastLogAt.get(label) || 0) >= LOG_INTERVAL_MS) {
      lastLogAt.set(label, now);
      console.error(`[seo] ${label} indisponible`, { message: error.message });
    }
    res.status(503).set("Retry-After", "60").type("text/plain; charset=utf-8").send("Service indisponible.");
    return null;
  }
}

/* ── GET /api/link-preview/head ──────────────────────────────────────────────
   Fragment <head> de la page (titre, description, canonique, robots, Open
   Graph, Twitter, JSON-LD), inclus par le nginx dans index.html pour TOUS les
   visiteurs (SSI). Public, lecture seule. */
export const getLinkPreviewHead = asyncHandler(async (req, res) => {
  const html = await sendOr503(res, () => buildSeoHeadHtml(requestedPath(req)), "En-tête SEO");
  if (html === null) return;
  res.set("Content-Type", "text/html; charset=utf-8");
  res.set("Cache-Control", "no-cache");
  res.send(html);
});

/* ── GET /api/link-preview ────────────────────────────────────────────────────
   Document HTML complet (même en-tête + navigation, contenu principal de la
   page, pied de page) pour les robots qui n'exécutent pas le JavaScript :
   aperçus de liens, Bing, assistants IA… (liste dans le nginx du front).
   Statut 200 comme la page vue par un visiteur. Public, lecture seule. */
export const getLinkPreview = asyncHandler(async (req, res) => {
  const html = await sendOr503(res, () => buildLinkPreviewHtml(requestedPath(req)), "Document SEO");
  if (html === null) return;
  res.set("Content-Type", "text/html; charset=utf-8");
  res.set("Cache-Control", "public, max-age=600");
  res.send(html);
});

/* ── GET /api/link-preview/image/:kind/:id ────────────────────────────────────
   Image enregistrée en base64 (formations, événements…) servie comme un vrai
   fichier image : les robots d'aperçu n'acceptent qu'une URL d'image. */
export const getLinkPreviewImage = asyncHandler(async (req, res) => {
  const image = await loadPreviewImage(req.params.kind, req.params.id);
  if (!image) {
    res.status(404).json({ message: "Image introuvable." });
    return;
  }
  res.set("Content-Type", image.contentType);
  res.set("Cache-Control", "public, max-age=86400");
  res.set("Cross-Origin-Resource-Policy", "cross-origin");
  res.send(image.buffer);
});

/* ── GET /api/seo/llms.txt et /api/seo/llms-full.txt ─────────────────────────
   Présentation du site pour les assistants IA (llmstxt.org), servie à
   https://9antra.tn/llms.txt par le nginx du front. Public, lecture seule. */
function llmsHandler(full) {
  return asyncHandler(async (req, res) => {
    const text = await sendOr503(res, () => buildLlmsText({ full }), full ? "llms-full.txt" : "llms.txt");
    if (text === null) return;
    res.set("Content-Type", "text/markdown; charset=utf-8");
    res.set("Cache-Control", "public, max-age=600");
    res.send(text);
  });
}

export const getLlmsTxt = llmsHandler(false);
export const getLlmsFullTxt = llmsHandler(true);
