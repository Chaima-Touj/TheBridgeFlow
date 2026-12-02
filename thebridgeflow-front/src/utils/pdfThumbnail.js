import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export async function renderPdfFirstPageThumbnail(file) {
  if (!file || file.type !== "application/pdf") return null;
  // Tâche de chargement détruite dans tous les cas (voir pdfText.js).
  let task;
  try {
    const pdfjs = await import("pdfjs-dist/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    task = pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(1, 540 / base.width) });
    const canvas = globalThis.document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return canvas.toDataURL("image/jpeg", 0.75);
  } catch {
    return null;
  } finally {
    await task?.destroy().catch(() => {});
  }
}
