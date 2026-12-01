import { useCallback, useEffect, useRef, useState } from "react";
import { FiMinus, FiPlus } from "react-icons/fi";
import "./PdfViewer.css";

export default function PdfViewer({ url, title = "Document PDF" }) {
  const rootRef = useRef(null);
  const pageRefs = useRef([]);
  const rendered = useRef(new Set());
  const renderGeneration = useRef(0);
  const renderTasks = useRef(new Map());
  const pdfRef = useRef(null);
  const [pdf, setPdf] = useState(null);
  const [error, setError] = useState("");
  const [scale, setScale] = useState(1);
  const [activePage, setActivePage] = useState(1);

  useEffect(() => {
    let alive = true;
    let loadingTask;
    renderGeneration.current += 1;
    renderTasks.current.forEach((task) => task.cancel?.());
    renderTasks.current.clear();
    rendered.current.clear();
    setPdf(null);
    setError("");
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist/build/pdf.mjs");
        const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        loadingTask = pdfjs.getDocument({ url });
        const loaded = await loadingTask.promise;
        if (!alive) { await loaded.destroy(); return; }
        pdfRef.current = loaded;
        setPdf(loaded);
      } catch {
        if (alive) setError("Impossible d’afficher ce PDF pour le moment.");
      }
    })();
    return () => {
      alive = false;
      renderTasks.current.forEach((task) => task.cancel?.());
      renderTasks.current.clear();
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

  return (
    <section className="sw-pdf" aria-label={`Lecteur PDF : ${title}`}>
      <div className="sw-pdf__toolbar">
        <span aria-live="polite">{pdf ? `Page ${activePage} sur ${pdf.numPages}` : error || "Chargement du document…"}</span>
        <div className="sw-pdf__zoom">
          <button type="button" onClick={() => changeScale(-0.1)} aria-label="Réduire le zoom" disabled={!pdf || scale <= 0.6}><FiMinus /></button>
          <span>{Math.round(scale * 100)}%</span>
          <button type="button" onClick={() => changeScale(0.1)} aria-label="Augmenter le zoom" disabled={!pdf || scale >= 1.8}><FiPlus /></button>
        </div>
      </div>
      <div className="sw-pdf__pages" ref={rootRef}>
        {error ? <p role="alert">{error}</p> : pdf && Array.from({ length: pdf.numPages }, (_, index) => (
          <div className="sw-pdf__page" data-page={index + 1} ref={(node) => { pageRefs.current[index] = node; }} key={index}>
            <canvas aria-label={`Page ${index + 1}`} />
          </div>
        ))}
      </div>
    </section>
  );
}
