import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FiMinus, FiPlus } from "react-icons/fi";
import "./PdfViewer.css";

/* Lecteur PDF intégré (pdf.js, chargé seulement ici) : pages dessinées au fil
   du défilement, zoom, sans bouton de téléchargement ni d'impression.
   Le parent le remonte avec key={url} pour un autre document. */
export default function PdfViewer({ url, title = "" }) {
  const { t } = useTranslation();
  const rootRef = useRef(null);
  const pageRefs = useRef([]);
  const rendered = useRef(new Set());
  const renderGeneration = useRef(0);
  const renderTasks = useRef(new Map());
  const pdfRef = useRef(null);
  const [pdf, setPdf] = useState(null);
  const [error, setError] = useState(false);
  const [scale, setScale] = useState(1);
  const [activePage, setActivePage] = useState(1);

  useEffect(() => {
    let alive = true;
    let loadingTask;
    const tasks = renderTasks.current;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist/build/pdf.mjs");
        const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        // isEvalSupported: false → aucune évaluation de code venant du PDF.
        loadingTask = pdfjs.getDocument({ url, isEvalSupported: false });
        const loaded = await loadingTask.promise;
        if (!alive) { await loaded.destroy(); return; }
        pdfRef.current = loaded;
        setPdf(loaded);
      } catch {
        if (alive) setError(true);
      }
    })();
    return () => {
      alive = false;
      tasks.forEach((task) => task.cancel?.());
      tasks.clear();
      pdfRef.current?.destroy?.();
      pdfRef.current = null;
      loadingTask?.destroy?.();
    };
  }, [url]);

  const renderPage = useCallback(async (number) => {
    const loaded = pdfRef.current;
    const canvas = pageRefs.current[number - 1]?.querySelector("canvas");
    if (!loaded || !canvas || rendered.current.has(number)) return;
    const generation = renderGeneration.current;
    rendered.current.add(number);
    try {
      const page = await loaded.getPage(number);
      if (generation !== renderGeneration.current) { rendered.current.delete(number); return; }
      const unscaled = page.getViewport({ scale: 1 });
      const parentWidth = Math.max(240, (rootRef.current?.clientWidth || unscaled.width) - 40);
      const viewport = page.getViewport({ scale: Math.min(2, parentWidth / unscaled.width) * scale });
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.ceil(viewport.width * ratio);
      canvas.height = Math.ceil(viewport.height * ratio);
      canvas.style.width = `${Math.ceil(viewport.width)}px`;
      canvas.style.height = `${Math.ceil(viewport.height)}px`;
      const context = canvas.getContext("2d", { alpha: false });
      const task = page.render({ canvasContext: context, viewport, transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0] });
      renderTasks.current.set(number, task);
      await task.promise;
      if (renderTasks.current.get(number) === task) renderTasks.current.delete(number);
    } catch {
      renderTasks.current.delete(number);
      rendered.current.delete(number);
    }
  }, [scale]);

  useEffect(() => {
    if (!pdf || !rootRef.current) return undefined;
    const nodes = pageRefs.current.filter(Boolean);
    if (!("IntersectionObserver" in window)) {
      nodes.forEach((_, index) => renderPage(index + 1));
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const number = Number(entry.target.dataset.page);
        setActivePage(number);
        renderPage(number);
      });
    }, { root: rootRef.current, rootMargin: "500px 0px", threshold: 0.01 });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [pdf, renderPage]);

  const changeScale = (delta) => {
    renderGeneration.current += 1;
    renderTasks.current.forEach((task) => task.cancel?.());
    renderTasks.current.clear();
    rendered.current.clear();
    setScale((current) => Math.max(0.6, Math.min(1.8, Math.round((current + delta) * 10) / 10)));
  };

  const status = error ? t("studentWorks.viewer.error") : pdf ? t("studentWorks.viewer.pageOf", { page: activePage, total: pdf.numPages }) : t("studentWorks.viewer.loading");

  return (
    <section className="sw-pdf" aria-label={t("studentWorks.viewer.label", { title })}>
      <div className="sw-pdf__toolbar">
        <span aria-live="polite">{status}</span>
        <div className="sw-pdf__zoom">
          <button type="button" onClick={() => changeScale(-0.1)} aria-label={t("studentWorks.viewer.zoomOut")} disabled={!pdf || scale <= 0.6}><FiMinus aria-hidden="true" /></button>
          <span>{Math.round(scale * 100)}%</span>
          <button type="button" onClick={() => changeScale(0.1)} aria-label={t("studentWorks.viewer.zoomIn")} disabled={!pdf || scale >= 1.8}><FiPlus aria-hidden="true" /></button>
        </div>
      </div>
      <div className="sw-pdf__pages" ref={rootRef}>
        {error ? <p role="alert">{t("studentWorks.viewer.error")}</p> : pdf && Array.from({ length: pdf.numPages }, (_, index) => (
          <div className="sw-pdf__page" data-page={index + 1} ref={(node) => { pageRefs.current[index] = node; }} key={index}>
            <canvas aria-label={t("studentWorks.viewer.page", { page: index + 1 })} />
          </div>
        ))}
      </div>
    </section>
  );
}
