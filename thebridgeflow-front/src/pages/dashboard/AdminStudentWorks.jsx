import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FiArrowDown, FiArrowUp, FiCheck, FiDownload, FiEdit2,
  FiFileText, FiMoreVertical, FiPlus, FiSearch, FiUpload, FiX,
} from "react-icons/fi";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import DriveOrUploadField from "../../components/admin/DriveOrUploadField.jsx";
import TagListInput from "../../components/admin/TagListInput.jsx";
import Modal from "../../components/common/Modal.jsx";
import DestructiveActionModal from "../../components/common/DestructiveActionModal.jsx";
import { studentWorksService } from "../../services/studentWorks.service.js";
import { uploadStudentWorkFileInChunks, studentWorkFileProblem, STUDENT_WORK_UPLOAD_ACCEPT } from "../../services/mediaUpload.service.js";
import { captureVideoPoster } from "../../utils/videoPoster.js";
import { renderPdfFirstPageThumbnail } from "../../utils/pdfThumbnail.js";
import { extractPdfText } from "../../utils/pdfText.js";
import { downloadCSV } from "../../utils/exportTable.js";
import { moveId } from "../../utils/testimonialOrder.js";
import { useReorderAnimation } from "../../hooks/useReorderAnimation.js";
import { resolveDriveThumbnailProxyUrl } from "../../constants/videoUrls.js";
import { changedFields, draftPayload, hasDraftContent } from "../../utils/studentWorkDraft.js";
import "./AdminFormations.css";
import "./AdminFeedbacks.css";
import "./AdminStudentWorks.css";

const EMPTY_FORM = { kind: "presentation", reportType: "pfe", title: "", summary: "", university: "", year: "", company: "", domain: "", technologies: [], thumbnail: "", thumbnailIsAuto: false, media: { provider: "google_drive", driveUrl: "", upload: "" }, isPublished: false };
const typeText = (item) => item.kind === "presentation" ? "Présentation PFE" : item.reportType === "stage" ? "Rapport de stage" : "Rapport PFE";
const dateTime = (value) => value ? new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Tunis" }).format(new Date(value)) : "—";
const tunisDateKey = (value) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Africa/Tunis" }).format(value).replaceAll("/", "-");
// Lien Drive → proxy du backend (le point /thumbnail de Drive est bloqué dans un <img>).
const cardImage = (src) => resolveDriveThumbnailProxyUrl(src) || src;
const timeText = (value) => new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Tunis" }).format(value);
// Empreinte du formulaire : sert à savoir si un document publié a des modifications non enregistrées.
const formFingerprint = (form) => JSON.stringify([form.kind, form.reportType, form.title, form.summary, form.university, form.year, form.company, form.domain, form.technologies, form.thumbnail, form.media, form.isPublished]);
const errorText = (error) => error?.response?.data?.message || error?.message || "Une erreur est survenue.";

function WorkEditor({ initial, submitting, formError, onClose, onSubmit, onDraftSaved, apiRef }) {
  const [form, setForm] = useState(() => structuredClone(initial));
  // Nouveau document ou document non publié : brouillon enregistré
  // automatiquement (une sortie par erreur ne perd rien). Un document déjà
  // publié n'est jamais modifié en ligne avant « Enregistrer ».
  const [draftMode] = useState(() => !initial._id || !initial.isPublished);
  const [initialFingerprint] = useState(() => formFingerprint(initial));
  const [autoSave, setAutoSave] = useState({ state: initial._id ? "saved" : "idle", at: null, message: "" });
  const workIdRef = useRef(initial._id || null);
  const savedRef = useRef(draftPayload(initial));
  const formRef = useRef(form);
  const queueRef = useRef(Promise.resolve());
  // Champs remplis automatiquement à partir du PDF (surlignés jusqu'à modification).
  const [autoFilled, setAutoFilled] = useState(() => new Set());
  const autoFilledRef = useRef(autoFilled);
  // Numéro de la lecture en cours : un résultat arrivé après un autre fichier,
  // une annulation, l'enregistrement ou la fermeture est ignoré.
  const readIdRef = useRef(0);
  const [reading, setReading] = useState({ state: "idle", count: 0, message: "" });
  const reportTypeTouchedRef = useRef(Boolean(initial._id));
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [fileName, setFileName] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [thumbnailBusy, setThumbnailBusy] = useState(false);
  const inputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => () => { abortRef.current?.abort(); readIdRef.current += 1; }, []);
  useEffect(() => { autoFilledRef.current = autoFilled; }, [autoFilled]);

  useEffect(() => { formRef.current = form; }, [form]);

  // Enregistrement du brouillon : envois en file (jamais deux créations),
  // seulement les champs modifiés, et seulement s'il y a quelque chose à garder.
  const saveDraft = useCallback(() => {
    const run = async () => {
      const payload = draftPayload(formRef.current);
      const changes = changedFields(payload, savedRef.current);
      if (!Object.keys(changes).length) return;
      if (!workIdRef.current && !hasDraftContent(payload)) return;
      setAutoSave((current) => ({ ...current, state: "saving" }));
      try {
        if (workIdRef.current) {
          await studentWorksService.update(workIdRef.current, changes);
          savedRef.current = { ...savedRef.current, ...changes };
        } else {
          const { data } = await studentWorksService.create({ ...payload, isPublished: false });
          workIdRef.current = data._id;
          savedRef.current = payload;
        }
        setAutoSave({ state: "saved", at: new Date(), message: "" });
        onDraftSaved?.();
      } catch (error) {
        setAutoSave({ state: "error", at: null, message: errorText(error) });
      }
    };
    queueRef.current = queueRef.current.then(run, run);
    return queueRef.current;
  }, [onDraftSaved]);

  // Pendant la saisie : enregistré environ une seconde après la dernière modification.
  useEffect(() => {
    if (!draftMode) return undefined;
    const timer = setTimeout(() => { saveDraft(); }, 1200);
    return () => clearTimeout(timer);
  }, [form, draftMode, saveDraft]);

  const dirtyPublished = !draftMode && formFingerprint(form) !== initialFingerprint;

  // Le parent ferme la fenêtre via ces fonctions (enregistrement en attente,
  // ou confirmation avant de perdre des modifications d'un document publié).
  useEffect(() => {
    if (!apiRef) return undefined;
    apiRef.current = { flush: () => (draftMode ? saveDraft() : Promise.resolve()), hasUnsavedPublishedChanges: () => dirtyPublished };
    return () => { apiRef.current = null; };
  }, [apiRef, draftMode, saveDraft, dirtyPublished]);

  // Fermeture de l'onglet : brouillon envoyé en secours ; document publié
  // modifié : le navigateur demande confirmation.
  useEffect(() => {
    const handleUnload = (event) => {
      if (!draftMode) {
        if (formFingerprint(formRef.current) !== initialFingerprint) { event.preventDefault(); event.returnValue = ""; }
        return;
      }
      const payload = draftPayload(formRef.current);
      const changes = changedFields(payload, savedRef.current);
      if (!Object.keys(changes).length || (!workIdRef.current && !hasDraftContent(payload))) return;
      const body = workIdRef.current ? { ...changes } : { ...payload, isPublished: false };
      if (body.thumbnail && body.thumbnail.length > 48000) delete body.thumbnail; // limite des envois « keepalive »
      studentWorksService.saveOnUnload(workIdRef.current, body);
    };
    window.addEventListener("beforeunload", handleUnload);
    return () => window.removeEventListener("beforeunload", handleUnload);
  }, [draftMode, initialFingerprint]);

  const edit = (key, value) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setAutoFilled((current) => {
      if (!current.has(key)) return current;
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  };
  const autoClass = (key) => (autoFilled.has(key) ? " is-autofilled" : "");
  const autoBadge = (key) => (autoFilled.has(key) ? <em className="sw-auto-badge">Rempli depuis le rapport</em> : null);

  // Arrête la lecture en cours et retire les repères (autre source choisie).
  const resetReading = () => {
    readIdRef.current += 1;
    setReading({ state: "idle", count: 0, message: "" });
    setAutoFilled(new Set());
  };

  // Rapport déposé : texte lu dans le navigateur, champs proposés par le
  // serveur. Sont remplis : les champs vides et ceux encore remplis depuis un
  // fichier précédent ; ce que l'admin a saisi n'est jamais écrasé.
  const fillFromPdf = async (file) => {
    const readId = ++readIdRef.current;
    const stale = () => readId !== readIdRef.current;
    setReading({ state: "reading", count: 0, message: "" });
    const text = await extractPdfText(file);
    if (stale()) return;
    if (!text || text.pages.join("").replace(/\s/g, "").length < 80) {
      // Nouveau fichier sans texte : les valeurs lues dans un fichier précédent ne le décrivent pas.
      const previousAuto = autoFilledRef.current;
      setForm((previous) => {
        const next = { ...previous };
        for (const key of previousAuto) if (key !== "reportType") next[key] = key === "technologies" ? [] : "";
        return next;
      });
      setReading({ state: "none", count: 0, message: "" });
      setAutoFilled(new Set());
      return;
    }
    try {
      const { data } = await studentWorksService.extractFields({ kind: formRef.current.kind, pages: text.pages, titleCandidate: text.titleCandidate });
      if (stale()) return;
      const proposed = data?.fields || {};
      const previousAuto = autoFilledRef.current;
      const isFree = (form, key) => previousAuto.has(key) || (key === "technologies" ? !form.technologies.length : !String(form[key] ?? "").trim());
      const current = formRef.current;
      const updates = {};
      for (const key of ["title", "university", "company", "domain", "summary"]) {
        if (isFree(current, key) && proposed[key]) updates[key] = proposed[key];
      }
      if (isFree(current, "year") && proposed.year) updates.year = String(proposed.year);
      if (isFree(current, "technologies") && proposed.technologies?.length) updates.technologies = proposed.technologies.slice(0, 20);
      if (current.kind === "report" && !reportTypeTouchedRef.current && ["pfe", "stage"].includes(proposed.reportType)) updates.reportType = proposed.reportType;
      const keys = Object.keys(updates);
      setForm((previous) => {
        const next = { ...previous };
        for (const key of keys) {
          if (key === "reportType" || isFree(previous, key)) next[key] = updates[key];
        }
        // Valeur d'un fichier précédent que le nouveau ne propose pas : retirée.
        for (const key of previousAuto) {
          if (key !== "reportType" && !keys.includes(key)) next[key] = key === "technologies" ? [] : "";
        }
        return next;
      });
      setAutoFilled(new Set(keys));
      setReading({ state: "done", count: keys.length, message: "" });
    } catch (error) {
      if (stale()) return;
      setReading(error?.response?.status === 422 ? { state: "none", count: 0, message: "" } : { state: "failed", count: 0, message: errorText(error) });
    }
  };

  const selectDocument = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = studentWorkFileProblem(file);
    if (problem) { setUploadError(problem === "size" ? "Le PDF est limité à 80 Mo et les vidéos à 300 Mo." : "Choisissez un PDF ou une vidéo MP4, WebM ou MOV."); return; }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setFileName(file.name);
    setProgress(0);
    setBusy(true);
    setUploadError("");
    setFieldError("");
    setForm((previous) => previous.thumbnailIsAuto
      ? { ...previous, thumbnail: "", thumbnailIsAuto: false }
      : previous);
    const isPdf = file.name.toLowerCase().endsWith(".pdf");
    if (isPdf) fillFromPdf(file);
    else resetReading();
    const posterTask = isPdf ? renderPdfFirstPageThumbnail(file) : captureVideoPoster(file);
    try {
      const [uploaded, poster] = await Promise.all([
        uploadStudentWorkFileInChunks(file, { signal: controller.signal, onProgress: setProgress }),
        posterTask,
      ]);
      setForm((previous) => ({
        ...previous,
        media: { provider: "upload", driveUrl: "", ...uploaded },
        ...(poster && (!previous.thumbnail || previous.thumbnailIsAuto) ? { thumbnail: poster, thumbnailIsAuto: true } : {}),
      }));
    } catch (error) {
      if (!controller.signal.aborted) setUploadError(errorText(error));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFieldError("");
    if (busy) { setFieldError("Attendez la fin de l’envoi du fichier."); return; }
    const hasMedia = form.media.provider === "upload" ? Boolean(form.media.upload) : Boolean(form.media.driveUrl.trim());
    if (form.isPublished && !form.title.trim()) { setFieldError("Ajoutez un titre avant de publier ce document."); return; }
    if (form.isPublished && !hasMedia) { setFieldError("Ajoutez le document (lien Google Drive ou fichier depuis l’ordinateur) avant de publier."); return; }
    const body = { ...draftPayload(form), isPublished: form.isPublished };
    // Lien saisi mais incomplet : envoyé tel quel pour que le serveur explique le problème.
    if (!body.media && form.media.provider === "google_drive" && form.media.driveUrl.trim()) body.media = { provider: "google_drive", driveUrl: form.media.driveUrl.trim() };
    if (!workIdRef.current && !hasDraftContent(body)) { setFieldError("Le formulaire est vide."); return; }
    readIdRef.current += 1; // une lecture tardive ne modifie plus le formulaire envoyé
    await queueRef.current; // un enregistrement automatique en cours se termine d'abord
    await onSubmit(body, workIdRef.current);
  };

  return (
    <form className="sw-admin-form" onSubmit={handleSubmit} noValidate>
      {fieldError && <p className="af-form-error" role="alert">{fieldError}</p>}
      {formError && <p className="af-form-error" role="alert">{formError}</p>}
      {uploadError && <p className="af-form-error" role="alert">{uploadError}</p>}
      {draftMode && <p className={`sw-autosave sw-autosave--${autoSave.state}`} role="status" aria-live="polite">
        {autoSave.state === "saving" ? "Enregistrement du brouillon…"
          : autoSave.state === "error" ? `Brouillon non enregistré : ${autoSave.message}`
            : autoSave.state === "saved" ? (autoSave.at ? `Brouillon enregistré à ${timeText(autoSave.at)}` : "Brouillon : vos modifications sont enregistrées automatiquement.")
              : "Vos saisies sont enregistrées automatiquement en brouillon : vous pourrez reprendre plus tard."}
      </p>}
      <section className="sw-admin-source">
        <h3>1. Le document</h3>
        <p className="sw-admin-source__lead">Choisissez le rapport ou la présentation en PDF depuis l’ordinateur : le titre, l'université, l'année, l'entreprise, le domaine, les technologies et le résumé se remplissent automatiquement. Vérifiez-les avant de publier.</p>
        <div className="af-thumb-mode-toggle" role="group" aria-label="Source du document">
          <button type="button" aria-pressed={form.media.provider === "google_drive"} className={`af-thumb-mode-btn${form.media.provider === "google_drive" ? " af-thumb-mode-btn--active" : ""}`} disabled={busy} onClick={() => { resetReading(); setForm((previous) => ({ ...previous, media: { ...previous.media, provider: "google_drive" } })); }}>Lien Google Drive</button>
          <button type="button" aria-pressed={form.media.provider === "upload"} className={`af-thumb-mode-btn${form.media.provider === "upload" ? " af-thumb-mode-btn--active" : ""}`} onClick={() => { setForm({ ...form, media: { ...form.media, provider: "upload" } }); if (!form.media.upload) inputRef.current?.click(); }}>Depuis l’ordinateur</button>
        </div>
        {form.media.provider === "google_drive" ? <label className="sw-admin-field"><span>Lien Google Drive, Docs ou Slides</span><input type="url" value={form.media.driveUrl || ""} onChange={(event) => setForm({ ...form, media: { ...form.media, driveUrl: event.target.value } })} placeholder="https://drive.google.com/file/d/…" /><small>Pour une présentation PowerPoint, exportez-la en PDF ou utilisez un lien Google Slides. Le remplissage automatique des champs fonctionne seulement avec un PDF choisi depuis l’ordinateur.</small></label> : <div className="sw-admin-file-box">
          <input ref={inputRef} type="file" accept={STUDENT_WORK_UPLOAD_ACCEPT} hidden onChange={selectDocument} />
          {busy ? <div className="afd-video-upload__progress" role="status" aria-live="polite"><div className="afd-video-upload__progress-head"><span>{fileName}</span><strong>{Math.round(progress * 100)}%</strong></div><div className="afd-video-upload__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}><span style={{ width: `${progress * 100}%` }} /></div><button type="button" className="btn btn-ghost" onClick={() => { resetReading(); abortRef.current?.abort(); }}><FiX /> Annuler l’envoi</button></div>
            : form.media.upload ? <div className="sw-admin-uploaded"><FiCheck /><span>{fileName || form.media.upload.split("/").at(-1)}</span><button className="btn btn-ghost" type="button" onClick={() => inputRef.current?.click()}><FiUpload /> Remplacer</button></div>
              : <button className="sw-admin-pick" type="button" onClick={() => inputRef.current?.click()}><FiUpload /><strong>Choisir un PDF ou une vidéo</strong><span>PDF ≤ 80 Mo · MP4, WebM ou MOV ≤ 300 Mo</span></button>}
        </div>}
        <p className={`sw-admin-reading sw-admin-reading--${reading.state}`} role="status" aria-live="polite">
          {reading.state === "idle" ? "" : reading.state === "reading" ? "Lecture du document… les champs vides vont se remplir automatiquement."
            : reading.state === "done" ? (reading.count ? `${reading.count === 1 ? "1 champ rempli" : `${reading.count} champs remplis`} à partir du document : vérifiez-les avant de publier.` : "Document lu : aucun champ vide à compléter.")
              : reading.state === "none" ? "Ce PDF ne contient pas de texte lisible (document scanné ?) : remplissez les champs à la main."
                : `Lecture automatique impossible : ${reading.message} Remplissez les champs à la main.`}
        </p>
      </section>

      <h3 className="sw-admin-step">2. Les informations</h3>
      <div className="sw-admin-form__grid">
        <label className={`sw-admin-field sw-admin-field--wide${autoClass("title")}`}><span>Titre <small>(obligatoire pour publier)</small>{autoBadge("title")}</span><input maxLength={200} value={form.title} onChange={(event) => edit("title", event.target.value)} /></label>
        {form.kind === "report" && <label className={`sw-admin-field${autoClass("reportType")}`}><span>Type de rapport *{autoBadge("reportType")}</span><select value={form.reportType} onChange={(event) => { reportTypeTouchedRef.current = true; edit("reportType", event.target.value); }}><option value="stage">Rapport de stage</option><option value="pfe">Rapport PFE</option></select></label>}
        <label className={`sw-admin-field${autoClass("university")}`}><span>Université / école{autoBadge("university")}</span><input maxLength={200} value={form.university} onChange={(event) => edit("university", event.target.value)} /></label>
        <label className={`sw-admin-field${autoClass("year")}`}><span>Année{autoBadge("year")}</span><input type="number" min="2000" max="2100" value={form.year} onChange={(event) => edit("year", event.target.value)} /></label>
        <label className={`sw-admin-field${autoClass("company")}`}><span>Entreprise d’accueil{autoBadge("company")}</span><input maxLength={200} value={form.company} onChange={(event) => edit("company", event.target.value)} /></label>
        <label className={`sw-admin-field${autoClass("domain")}`}><span>Domaine{autoBadge("domain")}</span><input maxLength={120} value={form.domain} onChange={(event) => edit("domain", event.target.value)} /></label>
        <label className={`sw-admin-field sw-admin-field--wide${autoClass("summary")}`}><span>Résumé{autoBadge("summary")}</span><textarea rows={5} maxLength={2000} value={form.summary} onChange={(event) => edit("summary", event.target.value)} /><small>{form.summary.length}/2000</small></label>
        <div className={`sw-admin-field--wide${autoClass("technologies")}`}>
          <TagListInput
            label="Technologies"
            badge={autoBadge("technologies")}
            value={form.technologies}
            onChange={(technologies) => edit("technologies", technologies)}
            placeholder="Ex. : Angular 12, Spring Boot, JWT, MySQL"
            hint="Collez une liste séparée par des virgules ou tapez une technologie puis Entrée : chaque élément devient une étiquette."
          />
        </div>
      </div>


      <section className="sw-admin-source">
        <h3>Miniature de la carte</h3>
        <DriveOrUploadField label="Lien d’image Drive ou image depuis le PC" value={form.thumbnail} hint={form.thumbnailIsAuto ? "Miniature extraite automatiquement du document" : ""} onBusyChange={setThumbnailBusy} onChange={(thumbnail) => setForm((previous) => ({ ...previous, thumbnail, thumbnailIsAuto: false }))} />
      </section>

      <label className="sw-admin-publish"><input type="checkbox" checked={form.isPublished} onChange={(event) => setForm({ ...form, isPublished: event.target.checked })} /><span><strong>Publier ce document</strong><small>Seuls les documents publiés sont visibles sur le site. Sans cette case, le document reste un brouillon.</small></span></label>
      <div className="sw-admin-form__actions"><button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting || busy}>Annuler</button><button type="submit" className="btn btn-primary" disabled={submitting || busy || thumbnailBusy}>{submitting ? "Enregistrement…" : "Enregistrer"}</button></div>
    </form>
  );
}

export default function AdminStudentWorks() {
  const { t } = useTranslation();
  const [tab, setTab] = useState("presentation");
  const [works, setWorks] = useState([]);
  const [reportChoices, setReportChoices] = useState([]);
  const [downloads, setDownloads] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [workFilter, setWorkFilter] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [removing, setRemoving] = useState(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  // Fenêtre d'édition : fonctions exposées par l'éditeur, et brouillon enregistré pendant la saisie.
  const editorApiRef = useRef(null);
  const draftSavedRef = useRef(false);
  const handleDraftSaved = useCallback(() => { draftSavedRef.current = true; }, []);
  const [removeError, setRemoveError] = useState("");
  const [dragId, setDragId] = useState("");
  const cardGridRef = useRef(null);
  const snapshotOrder = useReorderAnimation(cardGridRef);
  const currentKind = tab === "report" ? "report" : "presentation";

  const loadWorks = useCallback(async (kind) => {
    const { data } = await studentWorksService.adminList(kind);
    setWorks(data.items || []);
  }, []);

  // Données de l'onglet affiché ; « loadedKey » indique pour quelle demande
  // elles ont été chargées (pas de mise à jour d'état synchrone dans l'effet).
  const requestKey = `${tab}|${page}|${workFilter}`;
  const [loadedKey, setLoadedKey] = useState("");
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    const load = tab === "downloads"
      ? Promise.all([
        studentWorksService.adminList("report"),
        studentWorksService.downloads({ page, limit: 20, work: workFilter }),
      ]).then(([{ data: reports }, { data }]) => {
        if (!active) return;
        setReportChoices(reports.items || []);
        setDownloads(data.items || []);
        setPages(data.pages || 1);
        setTotal(data.total || 0);
      })
      : studentWorksService.adminList(currentKind).then(({ data }) => { if (active) setWorks(data.items || []); });
    load
      .then(() => { if (active) setError(""); })
      .catch((loadError) => { if (active) setError(errorText(loadError)); })
      .finally(() => { if (active) setLoadedKey(requestKey); });
    return () => { active = false; };
  }, [tab, currentKind, page, workFilter, requestKey]);


  const filteredWorks = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return works;
    return works.filter((work) => [work.title, work.company, work.university, work.domain, ...(work.technologies || [])].join(" ").toLowerCase().includes(needle));
  }, [works, query]);

  const openNew = () => { setEditorError(""); draftSavedRef.current = false; setEditor({ ...EMPTY_FORM, kind: currentKind, reportType: "stage", media: { ...EMPTY_FORM.media, provider: "upload" } }); };
  const openEdit = (work) => { setEditorError(""); draftSavedRef.current = false; setEditor({
    ...EMPTY_FORM, ...work,
    year: work.year || "",
    media: work.media?.provider === "upload"
      ? { provider: "upload", upload: work.media.file || "" }
      : { provider: "google_drive", driveUrl: work.media?.driveUrl || "", upload: "" },
  }); };

  // workId : document déjà créé (brouillon enregistré automatiquement ou document existant).
  const submitEditor = async (body, workId) => {
    setSaving(true);
    setEditorError("");
    setError("");
    try {
      if (workId) await studentWorksService.update(workId, body);
      else await studentWorksService.create(body);
      setEditor(null);
      draftSavedRef.current = false;
      setNotice(body.isPublished ? "Le document est enregistré et publié." : "Le document est enregistré en brouillon (non visible sur le site).");
      await loadWorks(currentKind);
    } catch (saveError) { setEditorError(errorText(saveError)); }
    finally { setSaving(false); }
  };

  const finishCloseEditor = async () => {
    setConfirmLeave(false);
    setEditor(null);
    if (draftSavedRef.current) {
      draftSavedRef.current = false;
      setNotice("Brouillon enregistré automatiquement : cliquez sur sa carte pour continuer.");
      await loadWorks(currentKind).catch((loadError) => setError(errorText(loadError)));
    }
  };

  // Fermeture (croix, Échap, Annuler) : un document publié modifié demande
  // confirmation ; un brouillon termine son enregistrement puis se ferme.
  const requestCloseEditor = async () => {
    const api = editorApiRef.current;
    if (api?.hasUnsavedPublishedChanges?.()) { setConfirmLeave(true); return; }
    await api?.flush?.();
    await finishCloseEditor();
  };

  const togglePublication = async (work) => {
    setError("");
    try {
      await studentWorksService.update(work._id, { isPublished: !work.isPublished });
      await loadWorks(currentKind);
      setNotice(work.isPublished ? "Le document n’est plus publié." : "Le document est publié.");
    } catch (saveError) { setError(errorText(saveError)); }
  };

  const saveOrder = async (ids) => {
    snapshotOrder();
    const byId = new Map(works.map((work) => [work._id, work]));
    const reordered = ids.map((id) => byId.get(id)).filter(Boolean);
    setWorks(reordered);
    setError("");
    try { await studentWorksService.reorder(currentKind, ids); }
    catch (saveError) { setError(errorText(saveError)); await loadWorks(currentKind); }
  };

  const reorder = (id, index) => {
    const ids = works.map((work) => work._id);
    saveOrder(moveId(ids, id, index));
  };

  const handleDrop = (targetId) => {
    if (!dragId || dragId === targetId) return;
    const ids = works.map((work) => work._id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, dragId);
    setDragId("");
    saveOrder(next);
  };

  const confirmDelete = async () => {
    if (!removing) return;
    try {
      await studentWorksService.remove(removing._id);
      setRemoving(null);
      await loadWorks(currentKind);
      setNotice("Le document a été supprimé.");
    } catch (deleteError) { setRemoveError(errorText(deleteError)); }
  };

  const changeDownloadsPage = (nextPage) => setPage(nextPage);
  const changeWorkFilter = (value) => { setWorkFilter(value); setPage(1); };

  const exportDownloads = async () => {
    try {
      const first = await studentWorksService.downloads({ page: 1, limit: 100, work: workFilter });
      const allItems = [...(first.data.items || [])];
      for (let currentPage = 2; currentPage <= (first.data.pages || 1); currentPage += 1) {
        const next = await studentWorksService.downloads({ page: currentPage, limit: 100, work: workFilter });
        allItems.push(...(next.data.items || []));
      }
      const rows = allItems.map((entry) => [entry.user?.name || "", entry.user?.email || "", entry.work?.title || "", entry.work ? typeText(entry.work) : "", dateTime(entry.createdAt)]);
      downloadCSV(`telechargements-travaux-${tunisDateKey(new Date())}.csv`, ["Nom", "Email", "Document", "Type", "Date et heure (Africa/Tunis)"], rows);
    } catch (exportError) { setError(errorText(exportError)); }
  };

  return (
    <DashboardLayout title="Présentations & rapports" subtitle="Gérez les documents visibles sur le site et suivez les téléchargements.">
      <section className="af-page sw-admin-page">
        <div className="af-header"><div><h1>Présentations & rapports</h1><p>Les documents sont publiés uniquement après votre validation.</p></div>{tab !== "downloads" && <button type="button" className="btn btn-primary" onClick={openNew}><FiPlus /> Ajouter un document</button>}</div>
        <div className="sw-admin-tabs" role="group" aria-label="Types de documents">
          <button type="button" aria-pressed={tab === "presentation"} className={tab === "presentation" ? "is-active" : ""} onClick={() => { setTab("presentation"); setQuery(""); setNotice(""); }}>Présentations</button>
          <button type="button" aria-pressed={tab === "report"} className={tab === "report" ? "is-active" : ""} onClick={() => { setTab("report"); setQuery(""); setNotice(""); }}>Rapports</button>
          <button type="button" aria-pressed={tab === "downloads"} className={tab === "downloads" ? "is-active" : ""} onClick={() => { setTab("downloads"); setPage(1); setNotice(""); }}>Téléchargements</button>
        </div>
        {notice && <p className="sw-admin-notice" role="status"><FiCheck /> {notice}<button type="button" aria-label="Fermer" onClick={() => setNotice("")}><FiX /></button></p>}
        {error && <p className="af-form-error" role="alert">{error}<button type="button" onClick={() => setError("")}>Fermer</button></p>}

        {tab !== "downloads" ? <>
          <label className="sw-admin-search"><FiSearch /><span className="sr-only">Rechercher les documents</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher par titre, entreprise ou technologie…" /></label>
          {loading ? <div className="sw-admin-empty">Chargement des documents…</div> : filteredWorks.length === 0 ? <div className="sw-admin-empty"><FiFileText /><h2>{works.length ? "Aucun résultat" : "Aucun document ajouté"}</h2><p>{works.length ? "Modifiez votre recherche." : "Ajoutez les présentations et rapports à publier sur le site."}</p>{!works.length && <button className="btn btn-primary" type="button" onClick={openNew}><FiPlus /> Ajouter un document</button>}</div> : <div ref={cardGridRef} className="afd-grid sw-admin-grid">
            {filteredWorks.map((work) => { const index = works.findIndex((entry) => entry._id === work._id); return <article className="afd-card sw-admin-card" key={work._id} data-reorder-key={work._id} draggable onDragStart={() => setDragId(work._id)} onDragEnd={() => setDragId("")} onDragOver={(event) => event.preventDefault()} onDrop={() => handleDrop(work._id)}>
              <div className="afd-card-thumb sw-admin-card__thumb" onClick={() => openEdit(work)}>{work.thumbnail ? <img src={cardImage(work.thumbnail)} alt="" loading="lazy" /> : <span><FiFileText /></span>}<span className={`sw-admin-status ${work.isPublished ? "is-published" : ""}`}>{work.isPublished ? "Publié" : "Brouillon"}</span></div>
              <div className="afd-card-body sw-admin-card__body"><span className="sw-admin-card__type">{typeText(work)}</span><h2 className="afd-card-name"><button type="button" className="sw-admin-card__open" onClick={() => openEdit(work)}>{work.title || "Brouillon sans titre"}</button></h2><p>{[work.university, work.year].filter(Boolean).join(" · ") || "Université et année non renseignées"}</p>{work.company && <p>{work.company}</p>}{work.domain && <p>{work.domain}</p>}{work.technologies?.length > 0 && <div className="sw-admin-card__tags">{work.technologies.slice(0, 5).map((technology) => <span key={technology}>{technology}</span>)}</div>}{work.kind === "report" && <small className="sw-admin-card__downloads">{work.downloadCount || 0} téléchargement(s)</small>}
                <div className="sw-admin-card__actions"><button type="button" className="btn btn-ghost" onClick={() => openEdit(work)}><FiEdit2 /> {work.isPublished ? "Modifier" : "Continuer"}</button><details className="sw-admin-menu"><summary aria-label={`Actions pour ${work.title || "le brouillon sans titre"}`}><FiMoreVertical /></summary><div role="menu"><button type="button" role="menuitem" onClick={() => togglePublication(work)}>{work.isPublished ? "Dépublier" : "Publier"}</button><button type="button" role="menuitem" onClick={() => reorder(work._id, 0)}>Mettre en premier</button><button type="button" role="menuitem" disabled={index === 0} onClick={() => reorder(work._id, index - 1)}><FiArrowUp /> Avancer</button><button type="button" role="menuitem" disabled={index === works.length - 1} onClick={() => reorder(work._id, index + 1)}><FiArrowDown /> Reculer</button><button type="button" role="menuitem" className="is-danger" onClick={() => { setRemoveError(""); setRemoving(work); }}>Supprimer</button></div></details></div>
              </div>
            </article>; })}
          </div>}
        </> : <section className="sw-admin-downloads">
          <div className="sw-admin-downloads__toolbar"><label><span>Filtrer par document</span><select value={workFilter} onChange={(event) => changeWorkFilter(event.target.value)}><option value="">Tous les rapports</option>{reportChoices.map((work) => <option value={work._id} key={work._id}>{work.title}</option>)}</select></label><button type="button" className="btn btn-ghost" onClick={exportDownloads} disabled={!total}><FiDownload /> Exporter CSV</button></div>
          {loading ? <div className="sw-admin-empty">Chargement des téléchargements…</div> : downloads.length === 0 ? <div className="sw-admin-empty"><FiDownload /><h2>Aucun téléchargement</h2><p>Les téléchargements enregistrés s’afficheront ici.</p></div> : <>
            <div className="sw-admin-table-wrap"><table className="sw-admin-table"><thead><tr><th>Utilisateur</th><th>Email</th><th>Document</th><th>Type</th><th>Date et heure (Tunis)</th></tr></thead><tbody>{downloads.map((entry) => <tr key={entry._id}><td>{entry.user?.name || "—"}</td><td>{entry.user?.email || "—"}</td><td>{entry.work?.title || "Document supprimé"}</td><td>{entry.work ? typeText(entry.work) : "—"}</td><td>{dateTime(entry.createdAt)}</td></tr>)}</tbody></table></div>
            <div className="sw-admin-pagination"><span>{total} téléchargement(s)</span><div><button type="button" className="btn btn-ghost" disabled={page <= 1} onClick={() => changeDownloadsPage(page - 1)}>Précédent</button><span>Page {page} / {pages}</span><button type="button" className="btn btn-ghost" disabled={page >= pages} onClick={() => changeDownloadsPage(page + 1)}>Suivant</button></div></div>
          </>}
        </section>}
      </section>

      {editor && <Modal title={editor._id ? (editor.isPublished ? "Modifier le document" : "Continuer le brouillon") : "Ajouter un document"} onClose={requestCloseEditor} maxWidth={760} className="sw-admin-modal"><WorkEditor initial={editor} submitting={saving} formError={editorError} onClose={requestCloseEditor} onSubmit={submitEditor} onDraftSaved={handleDraftSaved} apiRef={editorApiRef} /></Modal>}
      {confirmLeave && <DestructiveActionModal title="Quitter sans enregistrer ?" description="Ce document est publié : vos modifications ne seront pas enregistrées si vous quittez maintenant." itemName={editor?.title} consequence="Le document publié reste tel qu’il était." isLoading={false} confirmLabel="Quitter sans enregistrer" loadingLabel="…" cancelLabel="Continuer l’édition" onCancel={() => setConfirmLeave(false)} onConfirm={finishCloseEditor} />}
      {removing && <DestructiveActionModal title="Supprimer le document ?" description="Le document ne sera plus accessible sur le site :" itemName={removing.title} consequence="Cette action est définitive." error={removeError} isLoading={false} confirmLabel="Supprimer" loadingLabel="Suppression…" cancelLabel={t("common.cancel")} onCancel={() => setRemoving(null)} onConfirm={confirmDelete} />}
    </DashboardLayout>
  );
}
