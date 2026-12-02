import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { largestTextFromItems, pageTextFromItems } from "./pdfTextParse.js";

/* Texte d'un PDF lu dans le navigateur (pdf.js, chargé seulement ici) pour
   proposer les champs d'un rapport : premières pages (page de garde,
   remerciements, introduction) et dernières pages (souvent le résumé).
   Renvoie null si le fichier n'est pas un PDF lisible. */

const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);

export async function extractPdfText(file, { firstPages = 10, lastPages = 2 } = {}) {
  if (!file || (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name || ""))) return null;
  // La tâche de chargement est détruite dans tous les cas (aussi quand le PDF
  // ne s'ouvre pas) : sinon le worker pdf.js et le fichier restent en mémoire.
  let task;
  try {
    const pdfjs = await import("pdfjs-dist/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    task = pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
    const document = await task.promise;
    const total = document.numPages;
    const numbers = [...new Set([...range(1, Math.min(firstPages, total)), ...range(Math.max(1, total - lastPages + 1), total)])];
    const pages = [];
    let titleCandidate = "";
    for (const number of numbers) {
      const page = await document.getPage(number);
      const { items } = await page.getTextContent();
      pages.push(pageTextFromItems(items));
      if (number === 1) titleCandidate = largestTextFromItems(items);
    }
    return { pages, titleCandidate, numPages: total };
  } catch {
    return null;
  } finally {
    await task?.destroy().catch(() => {});
  }
}
