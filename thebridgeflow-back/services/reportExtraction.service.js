import groqService from "./groq.service.js";
import { buildExtractionMessages, heuristicFields, mergeFields, normalizeFields, parseJsonObject } from "../utils/reportExtraction.js";

const AI_TIMEOUT_MS = 30_000;
// Limites de base de Groq pour openai/gpt-oss-20b : environ 8 000 jetons par
// minute (partagés avec l'assistant SAGE). Extrait envoyé + réponse : bien en dessous.
const AI_MAX_CHARS = 14_000;
const AI_PAGE_CHARS = 3_000;
const AI_MAX_TOKENS = 1_800;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("délai dépassé")), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Extrait pour l'IA : page de garde, dernières pages (résumé), puis les
    autres dans l'ordre, dans la limite du budget ; ordre d'origine conservé. */
export function aiExcerpt(pages) {
  const trimmed = pages.map((page) => page.slice(0, AI_PAGE_CHARS));
  const order = [0, trimmed.length - 1, trimmed.length - 2, ...trimmed.keys()].filter((index, position, all) => index >= 0 && all.indexOf(index) === position);
  const keep = new Set();
  let total = 0;
  for (const index of order) {
    if (total + trimmed[index].length > AI_MAX_CHARS) continue;
    keep.add(index);
    total += trimmed[index].length;
  }
  return trimmed.filter((_, index) => keep.has(index));
}

/* Champs proposés pour un document à partir du texte de son PDF : l'IA déjà
   utilisée par la plateforme (Groq, voir groq.service.js) quand elle est
   configurée, complétée par les règles automatiques ; sans IA ou en cas
   d'échec, les règles seules. Ne lève jamais d'erreur. */
export async function extractReportFields(pages, { kind = "report", titleCandidate = "", ai = groqService, aiEnabled = Boolean(process.env.GROQ_API_KEY) } = {}) {
  const fallback = heuristicFields(pages, { titleCandidate });
  if (!aiEnabled) return { fields: fallback, source: "rules" };
  try {
    const { text } = await withTimeout(
      ai.chat(buildExtractionMessages(aiExcerpt(pages), { kind, titleCandidate }), { temperature: 0.1, maxTokens: AI_MAX_TOKENS, reasoningEffort: "low" }),
      AI_TIMEOUT_MS,
    );
    const parsed = parseJsonObject(text);
    if (!parsed) throw new Error("réponse sans objet JSON");
    return { fields: mergeFields(normalizeFields(parsed), fallback), source: "ai" };
  } catch (error) {
    console.warn("[student-works] Lecture du document par l'IA impossible : règles automatiques utilisées", { message: error.message, status: error.status });
    return { fields: fallback, source: "rules" };
  }
}
