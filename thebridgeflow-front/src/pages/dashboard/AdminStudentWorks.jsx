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
const typeText = (item, t) => t(item.kind === "presentation" ? "studentWorks.presentationBadge" : item.reportType === "stage" ? "studentWorks.internshipReport" : "studentWorks.pfeReport");
// Dates et heures dans la langue affichée (chiffres latins, heure de Tunis).
const LOCALES = { fr: "fr-FR", en: "en-GB", ar: "ar-TN" };
const localeOf = (language) => LOCALES[String(language || "").slice(0, 2)] || LOCALES.fr;
const dateTime = (value, locale) => value ? new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn", timeZone: "Africa/Tunis" }).format(new Date(value)) : "—";
const tunisDateKey = (value) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Africa/Tunis" }).format(value).replaceAll("/", "-");
// Lien Drive → proxy du backend (le point /thumbnail de Drive est bloqué dans un <img>).
const cardImage = (src) => resolveDriveThumbnailProxyUrl(src) || src;
const timeText = (value, locale) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn", timeZone: "Africa/Tunis" }).format(value);
// Empreinte du formulaire : sert à savoir si un document publié a des modifications non enregistrées.
const formFingerprint = (form) => JSON.stringify([form.kind, form.reportType, form.title, form.summary, form.university, form.year, form.company, form.domain, form.technologies, form.thumbnail, form.media, form.isPublished]);
// Messages gardés dans l'état : clé de traduction ({ key, params }), traduite à
// l'affichage (elle suit un changement de langue), ou texte déjà prêt (serveur).
const msgKey = (key, params) => ({ key, params });
const resolveText = (t, value) => (value && typeof value === "object" ? t(value.key, value.params) : value);
const errorText = (error) => error?.response?.data?.message || error?.message || msgKey("studentWorks.admin.errors.generic");

function WorkEditor({ initial, submitting, formError, onClose, onSubmit, onDraftSaved, apiRef }) {
  const { t, i18n } = useTranslation();
  const locale = localeOf(i18n.language);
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
  const autoBadge = (key) => (autoFilled.has(key) ? <em className="sw-auto-badge">{t("studentWorks.admin.editor.autoFilledBadge")}</em> : null);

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
    if (problem) { setUploadError(msgKey(problem === "size" ? "studentWorks.admin.editor.fileTooLarge" : "studentWorks.admin.editor.fileTypeInvalid")); return; }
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
    if (busy) { setFieldError(msgKey("studentWorks.admin.editor.errors.uploadInProgress")); return; }
    const hasMedia = form.media.provider === "upload" ? Boolean(form.media.upload) : Boolean(form.media.driveUrl.trim());
    if (form.isPublished && !form.title.trim()) { setFieldError(msgKey("studentWorks.admin.editor.errors.titleRequired")); return; }
    if (form.isPublished && !hasMedia) { setFieldError(msgKey("studentWorks.admin.editor.errors.mediaRequired")); return; }
    const body = { ...draftPayload(form), isPublished: form.isPublished };
    // Lien saisi mais incomplet : envoyé tel quel pour que le serveur explique le problème.
    if (!body.media && form.media.provider === "google_drive" && form.media.driveUrl.trim()) body.media = { provider: "google_drive", driveUrl: form.media.driveUrl.trim() };
    if (!workIdRef.current && !hasDraftContent(body)) { setFieldError(msgKey("studentWorks.admin.editor.errors.empty")); return; }
    readIdRef.current += 1; // une lecture tardive ne modifie plus le formulaire envoyé
    await queueRef.current; // un enregistrement automatique en cours se termine d'abord
    await onSubmit(body, workIdRef.current);
  };

  return (
    <form className="sw-admin-form" onSubmit={handleSubmit} noValidate>
      {fieldError && <p className="af-form-error" role="alert">{resolveText(t, fieldError)}</p>}
      {formError && <p className="af-form-error" role="alert">{resolveText(t, formError)}</p>}
      {uploadError && <p className="af-form-error" role="alert">{resolveText(t, uploadError)}</p>}
      {draftMode && <p className={`sw-autosave sw-autosave--${autoSave.state}`} role="status" aria-live="polite">
        {autoSave.state === "saving" ? t("studentWorks.admin.autosave.saving")
          : autoSave.state === "error" ? t("studentWorks.admin.autosave.error", { message: resolveText(t, autoSave.message) })
            : autoSave.state === "saved" ? (autoSave.at ? t("studentWorks.admin.autosave.savedAt", { time: timeText(autoSave.at, locale) }) : t("studentWorks.admin.autosave.saved"))
              : t("studentWorks.admin.autosave.idle")}
      </p>}
      <section className="sw-admin-source">
        <h3>{t("studentWorks.admin.editor.documentStep")}</h3>
        <p className="sw-admin-source__lead">{t("studentWorks.admin.editor.documentLead")}</p>
        <div className="af-thumb-mode-toggle" role="group" aria-label={t("studentWorks.admin.editor.sourceLabel")}>
          <button type="button" aria-pressed={form.media.provider === "google_drive"} className={`af-thumb-mode-btn${form.media.provider === "google_drive" ? " af-thumb-mode-btn--active" : ""}`} disabled={busy} onClick={() => { resetReading(); setForm((previous) => ({ ...previous, media: { ...previous.media, provider: "google_drive" } })); }}>{t("studentWorks.admin.editor.sourceDrive")}</button>
          <button type="button" aria-pressed={form.media.provider === "upload"} className={`af-thumb-mode-btn${form.media.provider === "upload" ? " af-thumb-mode-btn--active" : ""}`} onClick={() => { setForm({ ...form, media: { ...form.media, provider: "upload" } }); if (!form.media.upload) inputRef.current?.click(); }}>{t("studentWorks.admin.editor.sourceUpload")}</button>
        </div>
        {form.media.provider === "google_drive" ? <label className="sw-admin-field"><span>{t("studentWorks.admin.editor.driveLabel")}</span><input type="url" value={form.media.driveUrl || ""} onChange={(event) => setForm({ ...form, media: { ...form.media, driveUrl: event.target.value } })} placeholder="https://drive.google.com/file/d/…" /><small>{t("studentWorks.admin.editor.driveHelp")}</small></label> : <div className="sw-admin-file-box">
          <input ref={inputRef} type="file" accept={STUDENT_WORK_UPLOAD_ACCEPT} hidden onChange={selectDocument} />
          {busy ? <div className="afd-video-upload__progress" role="status" aria-live="polite"><div className="afd-video-upload__progress-head"><span>{fileName}</span><strong>{Math.round(progress * 100)}%</strong></div><div className="afd-video-upload__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}><span style={{ width: `${progress * 100}%` }} /></div><button type="button" className="btn btn-ghost" onClick={() => { resetReading(); abortRef.current?.abort(); }}><FiX /> {t("studentWorks.admin.editor.cancelUpload")}</button></div>
            : form.media.upload ? <div className="sw-admin-uploaded"><FiCheck /><span>{fileName || form.media.upload.split("/").at(-1)}</span><button className="btn btn-ghost" type="button" onClick={() => inputRef.current?.click()}><FiUpload /> {t("studentWorks.admin.editor.replace")}</button></div>
              : <button className="sw-admin-pick" type="button" onClick={() => inputRef.current?.click()}><FiUpload /><strong>{t("studentWorks.admin.editor.choose")}</strong><span>{t("studentWorks.admin.editor.formats")}</span></button>}
        </div>}
        <p className={`sw-admin-reading sw-admin-reading--${reading.state}`} role="status" aria-live="polite">
          {reading.state === "idle" ? "" : reading.state === "reading" ? t("studentWorks.admin.reading.reading")
            : reading.state === "done" ? (reading.count ? t("studentWorks.admin.reading.done", { count: reading.count }) : t("studentWorks.admin.reading.nothingToFill"))
              : reading.state === "none" ? t("studentWorks.admin.reading.noText")
                : t("studentWorks.admin.reading.failed", { message: resolveText(t, reading.message) })}
        </p>
      </section>

      <h3 className="sw-admin-step">{t("studentWorks.admin.editor.infoStep")}</h3>
      <div className="sw-admin-form__grid">
        <label className={`sw-admin-field sw-admin-field--wide${autoClass("title")}`}><span>{t("studentWorks.admin.fields.title")} <small>{t("studentWorks.admin.fields.titleRequired")}</small>{autoBadge("title")}</span><input maxLength={200} value={form.title} onChange={(event) => edit("title", event.target.value)} /></label>
        {form.kind === "report" && <label className={`sw-admin-field${autoClass("reportType")}`}><span>{t("studentWorks.reportType")} *{autoBadge("reportType")}</span><select value={form.reportType} onChange={(event) => { reportTypeTouchedRef.current = true; edit("reportType", event.target.value); }}><option value="stage">{t("studentWorks.internshipReport")}</option><option value="pfe">{t("studentWorks.pfeReport")}</option></select></label>}
        <label className={`sw-admin-field${autoClass("university")}`}><span>{t("studentWorks.admin.fields.university")}{autoBadge("university")}</span><input maxLength={200} value={form.university} onChange={(event) => edit("university", event.target.value)} /></label>
        <label className={`sw-admin-field${autoClass("year")}`}><span>{t("studentWorks.year")}{autoBadge("year")}</span><input type="number" min="2000" max="2100" value={form.year} onChange={(event) => edit("year", event.target.value)} /></label>
        <label className={`sw-admin-field${autoClass("company")}`}><span>{t("studentWorks.admin.fields.company")}{autoBadge("company")}</span><input maxLength={200} value={form.company} onChange={(event) => edit("company", event.target.value)} /></label>
        <label className={`sw-admin-field${autoClass("domain")}`}><span>{t("studentWorks.domain")}{autoBadge("domain")}</span><input maxLength={120} value={form.domain} onChange={(event) => edit("domain", event.target.value)} /></label>
        <label className={`sw-admin-field sw-admin-field--wide${autoClass("summary")}`}><span>{t("studentWorks.admin.fields.summary")}{autoBadge("summary")}</span><textarea rows={5} maxLength={2000} value={form.summary} onChange={(event) => edit("summary", event.target.value)} /><small>{form.summary.length}/2000</small></label>
        <div className={`sw-admin-field--wide${autoClass("technologies")}`}>
          <TagListInput
            label={t("studentWorks.admin.fields.technologies")}
            badge={autoBadge("technologies")}
            value={form.technologies}
            onChange={(technologies) => edit("technologies", technologies)}
            placeholder={t("studentWorks.admin.fields.technologiesPlaceholder")}
            hint={t("studentWorks.admin.fields.technologiesHint")}
          />
        </div>
      </div>


      <section className="sw-admin-source">
        <h3>{t("studentWorks.admin.editor.thumbnailStep")}</h3>
        <DriveOrUploadField label={t("studentWorks.admin.editor.thumbnailLabel")} value={form.thumbnail} hint={form.thumbnailIsAuto ? t("studentWorks.admin.editor.thumbnailAuto") : ""} onBusyChange={setThumbnailBusy} onChange={(thumbnail) => setForm((previous) => ({ ...previous, thumbnail, thumbnailIsAuto: false }))} />
      </section>

      <label className="sw-admin-publish"><input type="checkbox" checked={form.isPublished} onChange={(event) => setForm({ ...form, isPublished: event.target.checked })} /><span><strong>{t("studentWorks.admin.editor.publish")}</strong><small>{t("studentWorks.admin.editor.publishHelp")}</small></span></label>
      <div className="sw-admin-form__actions"><button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting || busy}>{t("common.cancel")}</button><button type="submit" className="btn btn-primary" disabled={submitting || busy || thumbnailBusy}>{submitting ? t("studentWorks.admin.editor.saving") : t("common.save")}</button></div>
    </form>
  );
}

export default function AdminStudentWorks() {
  const { t, i18n } = useTranslation();
  const locale = localeOf(i18n.language);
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
      setNotice(msgKey(body.isPublished ? "studentWorks.admin.notices.savedPublished" : "studentWorks.admin.notices.savedDraft"));
      await loadWorks(currentKind);
    } catch (saveError) { setEditorError(errorText(saveError)); }
    finally { setSaving(false); }
  };

  const finishCloseEditor = async () => {
    setConfirmLeave(false);
    setEditor(null);
    if (draftSavedRef.current) {
      draftSavedRef.current = false;
      setNotice(msgKey("studentWorks.admin.notices.draftAutoSaved"));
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
      setNotice(msgKey(work.isPublished ? "studentWorks.admin.notices.unpublished" : "studentWorks.admin.notices.published"));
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
      setNotice(msgKey("studentWorks.admin.notices.deleted"));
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
      const rows = allItems.map((entry) => [entry.user?.name || "", entry.user?.email || "", entry.work?.title || "", entry.work ? typeText(entry.work, t) : "", dateTime(entry.createdAt, locale)]);
      downloadCSV(`telechargements-travaux-${tunisDateKey(new Date())}.csv`, [t("studentWorks.admin.downloads.csvName"), t("studentWorks.admin.downloads.colEmail"), t("studentWorks.admin.downloads.colDocument"), t("studentWorks.admin.downloads.colType"), t("studentWorks.admin.downloads.csvDate")], rows);
    } catch (exportError) { setError(errorText(exportError)); }
  };

  return (
    <DashboardLayout title={t("studentWorks.admin.title")} subtitle={t("studentWorks.admin.subtitle")}>
      <section className="af-page sw-admin-page">
        <div className="af-header"><div><h1>{t("studentWorks.admin.title")}</h1><p>{t("studentWorks.admin.lead")}</p></div>{tab !== "downloads" && <button type="button" className="btn btn-primary" onClick={openNew}><FiPlus /> {t("studentWorks.admin.addDocument")}</button>}</div>
        <div className="sw-admin-tabs" role="group" aria-label={t("studentWorks.admin.tabs.label")}>
          <button type="button" aria-pressed={tab === "presentation"} className={tab === "presentation" ? "is-active" : ""} onClick={() => { setTab("presentation"); setQuery(""); setNotice(""); }}>{t("studentWorks.admin.tabs.presentations")}</button>
          <button type="button" aria-pressed={tab === "report"} className={tab === "report" ? "is-active" : ""} onClick={() => { setTab("report"); setQuery(""); setNotice(""); }}>{t("studentWorks.admin.tabs.reports")}</button>
          <button type="button" aria-pressed={tab === "downloads"} className={tab === "downloads" ? "is-active" : ""} onClick={() => { setTab("downloads"); setPage(1); setNotice(""); }}>{t("studentWorks.admin.tabs.downloads")}</button>
        </div>
        {notice && <p className="sw-admin-notice" role="status"><FiCheck /> {resolveText(t, notice)}<button type="button" aria-label={t("common.close")} onClick={() => setNotice("")}><FiX /></button></p>}
        {error && <p className="af-form-error" role="alert">{resolveText(t, error)}<button type="button" onClick={() => setError("")}>{t("common.close")}</button></p>}

        {tab !== "downloads" ? <>
          <label className="sw-admin-search"><FiSearch /><span className="sr-only">{t("studentWorks.admin.search.label")}</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("studentWorks.admin.search.placeholder")} /></label>
          {loading ? <div className="sw-admin-empty">{t("studentWorks.admin.list.loading")}</div> : filteredWorks.length === 0 ? <div className="sw-admin-empty"><FiFileText /><h2>{works.length ? t("studentWorks.noResults") : t("studentWorks.admin.list.emptyTitle")}</h2><p>{works.length ? t("studentWorks.admin.list.noResultsText") : t("studentWorks.admin.list.emptyText")}</p>{!works.length && <button className="btn btn-primary" type="button" onClick={openNew}><FiPlus /> {t("studentWorks.admin.addDocument")}</button>}</div> : <div ref={cardGridRef} className="afd-grid sw-admin-grid">
            {filteredWorks.map((work) => { const index = works.findIndex((entry) => entry._id === work._id); return <article className="afd-card sw-admin-card" key={work._id} data-reorder-key={work._id} draggable onDragStart={() => setDragId(work._id)} onDragEnd={() => setDragId("")} onDragOver={(event) => event.preventDefault()} onDrop={() => handleDrop(work._id)}>
              <div className="afd-card-thumb sw-admin-card__thumb" onClick={() => openEdit(work)}>{work.thumbnail ? <img src={cardImage(work.thumbnail)} alt="" loading="lazy" /> : <span><FiFileText /></span>}<span className={`sw-admin-status ${work.isPublished ? "is-published" : ""}`}>{work.isPublished ? t("studentWorks.admin.card.published") : t("studentWorks.admin.card.draft")}</span></div>
              <div className="afd-card-body sw-admin-card__body"><span className="sw-admin-card__type">{typeText(work, t)}</span><h2 className="afd-card-name"><button type="button" className="sw-admin-card__open" onClick={() => openEdit(work)}>{work.title || t("studentWorks.admin.card.untitledDraft")}</button></h2><p>{[work.university, work.year].filter(Boolean).join(" · ") || t("studentWorks.admin.card.metaMissing")}</p>{work.company && <p>{work.company}</p>}{work.domain && <p>{work.domain}</p>}{work.technologies?.length > 0 && <div className="sw-admin-card__tags">{work.technologies.slice(0, 5).map((technology) => <span key={technology}>{technology}</span>)}</div>}{work.kind === "report" && <small className="sw-admin-card__downloads">{t("studentWorks.admin.downloadsCount", { count: work.downloadCount || 0 })}</small>}
                <div className="sw-admin-card__actions"><button type="button" className="btn btn-ghost" onClick={() => openEdit(work)}><FiEdit2 /> {work.isPublished ? t("studentWorks.admin.card.edit") : t("studentWorks.admin.card.continue")}</button><details className="sw-admin-menu"><summary aria-label={work.title ? t("studentWorks.admin.card.actionsFor", { title: work.title }) : t("studentWorks.admin.card.actionsForUntitled")}><FiMoreVertical /></summary><div role="menu"><button type="button" role="menuitem" onClick={() => togglePublication(work)}>{work.isPublished ? t("studentWorks.admin.card.unpublish") : t("studentWorks.admin.card.publish")}</button><button type="button" role="menuitem" onClick={() => reorder(work._id, 0)}>{t("studentWorks.admin.card.moveFirst")}</button><button type="button" role="menuitem" disabled={index === 0} onClick={() => reorder(work._id, index - 1)}><FiArrowUp /> {t("studentWorks.admin.card.moveUp")}</button><button type="button" role="menuitem" disabled={index === works.length - 1} onClick={() => reorder(work._id, index + 1)}><FiArrowDown /> {t("studentWorks.admin.card.moveDown")}</button><button type="button" role="menuitem" className="is-danger" onClick={() => { setRemoveError(""); setRemoving(work); }}>{t("studentWorks.admin.card.delete")}</button></div></details></div>
              </div>
            </article>; })}
          </div>}
        </> : <section className="sw-admin-downloads">
          <div className="sw-admin-downloads__toolbar"><label><span>{t("studentWorks.admin.downloads.filterLabel")}</span><select value={workFilter} onChange={(event) => changeWorkFilter(event.target.value)}><option value="">{t("studentWorks.allReports")}</option>{reportChoices.map((work) => <option value={work._id} key={work._id}>{work.title}</option>)}</select></label><button type="button" className="btn btn-ghost" onClick={exportDownloads} disabled={!total}><FiDownload /> {t("studentWorks.admin.downloads.exportCsv")}</button></div>
          {loading ? <div className="sw-admin-empty">{t("studentWorks.admin.downloads.loading")}</div> : downloads.length === 0 ? <div className="sw-admin-empty"><FiDownload /><h2>{t("studentWorks.admin.downloads.emptyTitle")}</h2><p>{t("studentWorks.admin.downloads.emptyText")}</p></div> : <>
            <div className="sw-admin-table-wrap"><table className="sw-admin-table"><thead><tr><th>{t("studentWorks.admin.downloads.colUser")}</th><th>{t("studentWorks.admin.downloads.colEmail")}</th><th>{t("studentWorks.admin.downloads.colDocument")}</th><th>{t("studentWorks.admin.downloads.colType")}</th><th>{t("studentWorks.admin.downloads.colDate")}</th></tr></thead><tbody>{downloads.map((entry) => <tr key={entry._id}><td>{entry.user?.name || "—"}</td><td>{entry.user?.email || "—"}</td><td>{entry.work?.title || t("studentWorks.admin.downloads.deletedDocument")}</td><td>{entry.work ? typeText(entry.work, t) : "—"}</td><td>{dateTime(entry.createdAt, locale)}</td></tr>)}</tbody></table></div>
            <div className="sw-admin-pagination"><span>{t("studentWorks.admin.downloadsCount", { count: total })}</span><div><button type="button" className="btn btn-ghost" disabled={page <= 1} onClick={() => changeDownloadsPage(page - 1)}>{t("studentWorks.admin.downloads.previous")}</button><span>{t("studentWorks.admin.downloads.pageOf", { page, pages })}</span><button type="button" className="btn btn-ghost" disabled={page >= pages} onClick={() => changeDownloadsPage(page + 1)}>{t("studentWorks.admin.downloads.next")}</button></div></div>
          </>}
        </section>}
      </section>

      {editor && <Modal title={editor._id ? (editor.isPublished ? t("studentWorks.admin.modal.edit") : t("studentWorks.admin.modal.continueDraft")) : t("studentWorks.admin.addDocument")} onClose={requestCloseEditor} maxWidth={760} className="sw-admin-modal"><WorkEditor initial={editor} submitting={saving} formError={editorError} onClose={requestCloseEditor} onSubmit={submitEditor} onDraftSaved={handleDraftSaved} apiRef={editorApiRef} /></Modal>}
      {confirmLeave && <DestructiveActionModal title={t("studentWorks.admin.leave.title")} description={t("studentWorks.admin.leave.description")} itemName={editor?.title} consequence={t("studentWorks.admin.leave.consequence")} isLoading={false} confirmLabel={t("studentWorks.admin.leave.confirm")} loadingLabel="…" cancelLabel={t("studentWorks.admin.leave.cancel")} onCancel={() => setConfirmLeave(false)} onConfirm={finishCloseEditor} />}
      {removing && <DestructiveActionModal title={t("studentWorks.admin.remove.title")} description={t("studentWorks.admin.remove.description")} itemName={removing.title} consequence={t("studentWorks.admin.remove.consequence")} error={resolveText(t, removeError)} isLoading={false} confirmLabel={t("studentWorks.admin.card.delete")} loadingLabel={t("studentWorks.admin.remove.deleting")} cancelLabel={t("common.cancel")} onCancel={() => setRemoving(null)} onConfirm={confirmDelete} />}
    </DashboardLayout>
  );
}
