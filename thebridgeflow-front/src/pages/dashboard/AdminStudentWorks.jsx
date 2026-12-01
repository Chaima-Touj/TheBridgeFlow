import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FiArrowDown, FiArrowUp, FiCheck, FiDownload, FiEdit2,
  FiFileText, FiMoreVertical, FiPlus, FiSearch, FiUpload, FiX,
} from "react-icons/fi";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import DriveOrUploadField from "../../components/admin/DriveOrUploadField.jsx";
import Modal from "../../components/common/Modal.jsx";
import DestructiveActionModal from "../../components/common/DestructiveActionModal.jsx";
import { studentWorksService } from "../../services/studentWorks.service.js";
import { uploadStudentWorkFileInChunks, studentWorkFileProblem, STUDENT_WORK_UPLOAD_ACCEPT } from "../../services/mediaUpload.service.js";
import { captureVideoPoster } from "../../utils/videoPoster.js";
import { renderPdfFirstPageThumbnail } from "../../utils/pdfThumbnail.js";
import { downloadCSV } from "../../utils/exportTable.js";
import { moveId } from "../../utils/testimonialOrder.js";
import { useReorderAnimation } from "../../hooks/useReorderAnimation.js";
import { resolveDriveThumbnailProxyUrl } from "../../constants/videoUrls.js";
import "./AdminFormations.css";
import "./AdminFeedbacks.css";
import "./AdminStudentWorks.css";

const EMPTY_FORM = { kind: "presentation", reportType: "pfe", title: "", summary: "", university: "", year: "", company: "", domain: "", technologies: [], thumbnail: "", thumbnailIsAuto: false, media: { provider: "google_drive", driveUrl: "", upload: "" }, isPublished: false };
const typeText = (item) => item.kind === "presentation" ? "Présentation PFE" : item.reportType === "stage" ? "Rapport de stage" : "Rapport PFE";
const dateTime = (value) => value ? new Intl.DateTimeFormat("fr-TN", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Tunis" }).format(new Date(value)) : "—";
const tunisDateKey = (value) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Africa/Tunis" }).format(value).replaceAll("/", "-");
// Lien Drive → proxy du backend (le point /thumbnail de Drive est bloqué dans un <img>).
const cardImage = (src) => resolveDriveThumbnailProxyUrl(src) || src;
const errorText = (error) => error?.response?.data?.message || error?.message || "Une erreur est survenue.";

function WorkEditor({ initial, submitting, formError, onClose, onSubmit }) {
  const [form, setForm] = useState(() => structuredClone(initial));
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [fileName, setFileName] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [technologyInput, setTechnologyInput] = useState("");
  const [thumbnailBusy, setThumbnailBusy] = useState(false);
  const inputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const addTechnologies = (value) => {
    const incoming = value.split(/[\n,;]/).map((item) => item.trim()).filter(Boolean);
    if (!incoming.length) return;
    setForm((previous) => ({ ...previous, technologies: [...new Set([...previous.technologies, ...incoming])].slice(0, 20) }));
    setTechnologyInput("");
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
    if (!form.title.trim()) { setFieldError("Le titre est obligatoire."); return; }
    if (busy) { setFieldError("Attendez la fin de l’envoi du fichier."); return; }
    if (form.media.provider === "upload" ? !form.media.upload : !form.media.driveUrl.trim()) { setFieldError("Ajoutez un fichier ou un lien Google Drive valide."); return; }
    const body = {
      ...form,
      year: form.year ? Number(form.year) : null,
      media: form.media.provider === "upload" ? { provider: "upload", upload: form.media.upload } : { provider: "google_drive", driveUrl: form.media.driveUrl.trim() },
    };
    await onSubmit(body);
  };

  return (
    <form className="sw-admin-form" onSubmit={handleSubmit} noValidate>
      {fieldError && <p className="af-form-error" role="alert">{fieldError}</p>}
      {formError && <p className="af-form-error" role="alert">{formError}</p>}
      {uploadError && <p className="af-form-error" role="alert">{uploadError}</p>}
      <div className="sw-admin-form__grid">
        <label className="sw-admin-field sw-admin-field--wide"><span>Titre *</span><input autoFocus maxLength={200} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></label>
        {form.kind === "report" && <label className="sw-admin-field"><span>Type de rapport *</span><select value={form.reportType} onChange={(event) => setForm({ ...form, reportType: event.target.value })}><option value="stage">Rapport de stage</option><option value="pfe">Rapport PFE</option></select></label>}
        <label className="sw-admin-field"><span>Université / école</span><input maxLength={200} value={form.university} onChange={(event) => setForm({ ...form, university: event.target.value })} /></label>
        <label className="sw-admin-field"><span>Année</span><input type="number" min="2000" max="2100" value={form.year} onChange={(event) => setForm({ ...form, year: event.target.value })} /></label>
        <label className="sw-admin-field"><span>Entreprise d’accueil</span><input maxLength={200} value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} /></label>
        <label className="sw-admin-field"><span>Domaine</span><input maxLength={120} value={form.domain} onChange={(event) => setForm({ ...form, domain: event.target.value })} /></label>
        <label className="sw-admin-field sw-admin-field--wide"><span>Résumé</span><textarea rows={4} maxLength={2000} value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} /><small>{form.summary.length}/2000</small></label>
        <fieldset className="sw-admin-field sw-admin-field--wide"><legend>Technologies</legend>
          <div className="sw-admin-tags">{form.technologies.map((technology) => <span key={technology}>{technology}<button type="button" aria-label={`Supprimer ${technology}`} onClick={() => setForm((previous) => ({ ...previous, technologies: previous.technologies.filter((item) => item !== technology) }))}><FiX /></button></span>)}</div>
          <div className="sw-admin-tag-input"><input value={technologyInput} maxLength={60} onChange={(event) => setTechnologyInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addTechnologies(technologyInput); } }} placeholder="React, Python…" /><button type="button" onClick={() => addTechnologies(technologyInput)}>Ajouter</button></div>
        </fieldset>
      </div>

      <section className="sw-admin-source">
        <h3>Document à afficher</h3>
        <div className="af-thumb-mode-toggle" role="group" aria-label="Source du document">
          <button type="button" aria-pressed={form.media.provider === "google_drive"} className={`af-thumb-mode-btn${form.media.provider === "google_drive" ? " af-thumb-mode-btn--active" : ""}`} disabled={busy} onClick={() => setForm({ ...form, media: { ...form.media, provider: "google_drive" } })}>Lien Google Drive</button>
          <button type="button" aria-pressed={form.media.provider === "upload"} className={`af-thumb-mode-btn${form.media.provider === "upload" ? " af-thumb-mode-btn--active" : ""}`} onClick={() => { setForm({ ...form, media: { ...form.media, provider: "upload" } }); if (!form.media.upload) inputRef.current?.click(); }}>Depuis l’ordinateur</button>
        </div>
        {form.media.provider === "google_drive" ? <label className="sw-admin-field"><span>Lien Google Drive, Docs ou Slides</span><input type="url" value={form.media.driveUrl || ""} onChange={(event) => setForm({ ...form, media: { ...form.media, driveUrl: event.target.value } })} placeholder="https://drive.google.com/file/d/…" /><small>Pour une présentation PowerPoint, exportez-la en PDF ou utilisez un lien Google Slides.</small></label> : <div className="sw-admin-file-box">
          <input ref={inputRef} type="file" accept={STUDENT_WORK_UPLOAD_ACCEPT} hidden onChange={selectDocument} />
          {busy ? <div className="afd-video-upload__progress" role="status" aria-live="polite"><div className="afd-video-upload__progress-head"><span>{fileName}</span><strong>{Math.round(progress * 100)}%</strong></div><div className="afd-video-upload__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}><span style={{ width: `${progress * 100}%` }} /></div><button type="button" className="btn btn-ghost" onClick={() => abortRef.current?.abort()}><FiX /> Annuler l’envoi</button></div>
            : form.media.upload ? <div className="sw-admin-uploaded"><FiCheck /><span>{fileName || form.media.upload.split("/").at(-1)}</span><button className="btn btn-ghost" type="button" onClick={() => inputRef.current?.click()}><FiUpload /> Remplacer</button></div>
              : <button className="sw-admin-pick" type="button" onClick={() => inputRef.current?.click()}><FiUpload /><strong>Choisir un PDF ou une vidéo</strong><span>PDF ≤ 80 Mo · MP4, WebM ou MOV ≤ 300 Mo</span></button>}
        </div>}
      </section>

      <section className="sw-admin-source">
        <h3>Miniature de la carte</h3>
        <DriveOrUploadField label="Lien d’image Drive ou image depuis le PC" value={form.thumbnail} hint={form.thumbnailIsAuto ? "Miniature extraite automatiquement du document" : ""} onBusyChange={setThumbnailBusy} onChange={(thumbnail) => setForm((previous) => ({ ...previous, thumbnail, thumbnailIsAuto: false }))} />
      </section>

      <label className="sw-admin-publish"><input type="checkbox" checked={form.isPublished} onChange={(event) => setForm({ ...form, isPublished: event.target.checked })} /><span><strong>Publier ce document</strong><small>Seuls les documents publiés sont visibles sur le site.</small></span></label>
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

  const openNew = () => { setEditorError(""); setEditor({ ...EMPTY_FORM, kind: currentKind, reportType: "stage" }); };
  const openEdit = (work) => { setEditorError(""); setEditor({
    ...EMPTY_FORM, ...work,
    year: work.year || "",
    media: work.media?.provider === "upload"
      ? { provider: "upload", upload: work.media.file || "" }
      : { provider: "google_drive", driveUrl: work.media?.driveUrl || "", upload: "" },
  }); };

  const submitEditor = async (body) => {
    setSaving(true);
    setEditorError("");
    setError("");
    try {
      if (editor._id) await studentWorksService.update(editor._id, body);
      else await studentWorksService.create(body);
      setEditor(null);
      setNotice("Le document a été enregistré.");
      await loadWorks(currentKind);
    } catch (saveError) { setEditorError(errorText(saveError)); }
    finally { setSaving(false); }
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
              <div className="afd-card-thumb sw-admin-card__thumb">{work.thumbnail ? <img src={cardImage(work.thumbnail)} alt="" loading="lazy" /> : <span><FiFileText /></span>}<span className={`sw-admin-status ${work.isPublished ? "is-published" : ""}`}>{work.isPublished ? "Publié" : "Brouillon"}</span></div>
              <div className="afd-card-body sw-admin-card__body"><span className="sw-admin-card__type">{typeText(work)}</span><h2 className="afd-card-name">{work.title}</h2><p>{[work.university, work.year].filter(Boolean).join(" · ") || "Université et année non renseignées"}</p>{work.company && <p>{work.company}</p>}{work.domain && <p>{work.domain}</p>}{work.technologies?.length > 0 && <div className="sw-admin-card__tags">{work.technologies.slice(0, 5).map((technology) => <span key={technology}>{technology}</span>)}</div>}{work.kind === "report" && <small className="sw-admin-card__downloads">{work.downloadCount || 0} téléchargement(s)</small>}
                <div className="sw-admin-card__actions"><button type="button" className="btn btn-ghost" onClick={() => openEdit(work)}><FiEdit2 /> Modifier</button><details className="sw-admin-menu"><summary aria-label={`Actions pour ${work.title}`}><FiMoreVertical /></summary><div role="menu"><button type="button" role="menuitem" onClick={() => togglePublication(work)}>{work.isPublished ? "Dépublier" : "Publier"}</button><button type="button" role="menuitem" onClick={() => reorder(work._id, 0)}>Mettre en premier</button><button type="button" role="menuitem" disabled={index === 0} onClick={() => reorder(work._id, index - 1)}><FiArrowUp /> Avancer</button><button type="button" role="menuitem" disabled={index === works.length - 1} onClick={() => reorder(work._id, index + 1)}><FiArrowDown /> Reculer</button><button type="button" role="menuitem" className="is-danger" onClick={() => { setRemoveError(""); setRemoving(work); }}>Supprimer</button></div></details></div>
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

      {editor && <Modal title={editor._id ? "Modifier le document" : "Ajouter un document"} onClose={() => setEditor(null)} maxWidth={760} className="sw-admin-modal"><WorkEditor initial={editor} submitting={saving} formError={editorError} onClose={() => setEditor(null)} onSubmit={submitEditor} /></Modal>}
      {removing && <DestructiveActionModal title="Supprimer le document ?" description="Le document ne sera plus accessible sur le site :" itemName={removing.title} consequence="Cette action est définitive." error={removeError} isLoading={false} confirmLabel="Supprimer" loadingLabel="Suppression…" cancelLabel={t("common.cancel")} onCancel={() => setRemoving(null)} onConfirm={confirmDelete} />}
    </DashboardLayout>
  );
}
