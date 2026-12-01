import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { FiArrowLeft, FiAward, FiBriefcase, FiDownload, FiFileText, FiSearch, FiX } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import SiteNavbar from "../components/common/SiteNavbar.jsx";
import Loader from "../components/common/Loader.jsx";
import PdfViewer from "../components/common/PdfViewer.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useDocumentMeta, NOINDEX_FOLLOW, truncateForSEO } from "../hooks/useDocumentMeta.js";
import { studentWorksService } from "../services/studentWorks.service.js";
import { resolveMediaUrl } from "../utils/testimonialMedia.js";
import { resolveDriveThumbnailProxyUrl } from "../constants/videoUrls.js";
import "./StudentWorksPage.css";

const CONFIG = {
  presentation: {
    listPath: "/presentations-pfe",
    titleKey: "studentWorks.presentationsTitle",
    seoTitleKey: "studentWorks.presentationsSeoTitle",
    descriptionKey: "studentWorks.presentationsDescription",
    labelKey: "studentWorks.presentationBadge",
    emptyKey: "studentWorks.presentationsEmpty",
  },
  report: {
    listPath: "/rapports-stage-pfe",
    titleKey: "studentWorks.reportsTitle",
    seoTitleKey: "studentWorks.reportsSeoTitle",
    descriptionKey: "studentWorks.reportsDescription",
    labelKey: "studentWorks.reportBadge",
    emptyKey: "studentWorks.reportsEmpty",
  },
};

// Miniature : lien Drive → proxy du backend (le point /thumbnail de Drive est
// bloqué dans un <img> d'une autre origine) ; image enregistrée → adresse de l'API.
const workImage = (src) => (src ? resolveDriveThumbnailProxyUrl(src) || resolveMediaUrl(src) : "");
const EMPTY = [];

const reportKindLabel = (work, t) => work.reportType === "stage" ? t("studentWorks.internshipReport") : t("studentWorks.pfeReport");

function Card({ work, kind, t }) {
  const href = `${CONFIG[kind].listPath}/${work._id}`;
  return (
    <article className="sw-card">
      <div className="sw-card__media" aria-hidden="true">
        {work.thumbnail ? <img src={workImage(work.thumbnail)} loading="lazy" decoding="async" alt="" /> : (
          <span className="sw-card__fallback" aria-hidden="true">{kind === "presentation" ? <FiAward /> : <FiFileText />}</span>
        )}
        <span className="sw-card__badge">{kind === "presentation" ? t(CONFIG[kind].labelKey) : reportKindLabel(work, t)}</span>
      </div>
      <div className="sw-card__content">
        <h2 className="sw-card__title"><Link to={href} aria-label={`${t("studentWorks.openItem")}: ${work.title}`}>{work.title}</Link></h2>
        <p className="sw-card__meta">{[work.university, work.year].filter(Boolean).join(" · ") || t("studentWorks.metaUnavailable")}</p>
        {work.company && <p className="sw-card__company"><FiBriefcase aria-hidden="true" /> <span>{work.company}</span></p>}
        {work.domain && <p className="sw-card__domain">{work.domain}</p>}
        {work.technologies?.length > 0 && <ul className="sw-chips" aria-label={t("studentWorks.technologies")}>
          {work.technologies.slice(0, 6).map((technology) => <li key={technology}>{technology}</li>)}
        </ul>}
        <p className="sw-card__summary">{work.summary}</p>
        <span className="sw-card__more">{t("studentWorks.readMore")} <span aria-hidden="true">→</span></span>
      </div>
    </article>
  );
}

export function StudentWorksListPage({ kind }) {
  const { t } = useTranslation();
  const config = CONFIG[kind];
  // Résultat associé au type demandé : pas de remise à zéro synchrone dans l'effet.
  const [result, setResult] = useState({ kind: null, items: EMPTY, error: false });
  const loading = result.kind !== kind;
  const items = loading ? EMPTY : result.items;
  const error = !loading && result.error;
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState("");
  const [year, setYear] = useState("");
  const [technology, setTechnology] = useState("");
  const [reportType, setReportType] = useState("");

  useDocumentMeta({ title: t(config.seoTitleKey), description: t(config.descriptionKey), canonicalPath: config.listPath });

  useEffect(() => {
    let active = true;
    studentWorksService.list(kind)
      .then(({ data }) => { if (active) setResult({ kind, items: data.items || EMPTY, error: false }); })
      .catch(() => { if (active) setResult({ kind, items: EMPTY, error: true }); });
    return () => { active = false; };
  }, [kind]);

  const choices = useMemo(() => ({
    domains: [...new Set(items.map((item) => item.domain).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    years: [...new Set(items.map((item) => item.year).filter(Boolean))].sort((a, b) => b - a),
    technologies: [...new Set(items.flatMap((item) => item.technologies || []))].sort((a, b) => a.localeCompare(b)),
  }), [items]);
  const filteredItems = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return items.filter((item) => {
      const haystack = [item.title, item.summary, item.company, item.university, item.domain, ...(item.technologies || [])].join(" ").toLocaleLowerCase();
      return (!needle || haystack.includes(needle))
        && (!domain || item.domain === domain)
        && (!year || String(item.year) === year)
        && (!technology || item.technologies?.includes(technology))
        && (!reportType || item.reportType === reportType);
    });
  }, [items, query, domain, year, technology, reportType]);

  return (
    <div className="sw-page">
      <SiteNavbar />
      <section className="sw-hero">
        <div className="sw-hero__glow" aria-hidden="true" />
        <div className="sw-hero__inner">
          <Link className="sw-hero__eyebrow" to="/formations">{t("studentWorks.ourWork")}</Link>
          <h1>{t(config.titleKey)}</h1>
          <p>{t(config.descriptionKey)}</p>
          <span className="sw-hero__rule" aria-hidden="true" />
        </div>
      </section>

      <main id="main-content" className="sw-main" tabIndex="-1">
        {!loading && !error && items.length > 0 && <section className="sw-filters" aria-label={t("studentWorks.filters")}>
          <label className="sw-search">
            <FiSearch aria-hidden="true" />
            <span className="sr-only">{t("studentWorks.search")}</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("studentWorks.searchPlaceholder")} />
          </label>
          <div className="sw-filter-selects">
            {kind === "report" && <label><span className="sr-only">{t("studentWorks.reportType")}</span>
              <select value={reportType} onChange={(event) => setReportType(event.target.value)}><option value="">{t("studentWorks.allReports")}</option><option value="stage">{t("studentWorks.internshipReport")}</option><option value="pfe">{t("studentWorks.pfeReport")}</option></select>
            </label>}
            {choices.domains.length > 0 && <label><span className="sr-only">{t("studentWorks.domain")}</span>
              <select value={domain} onChange={(event) => setDomain(event.target.value)}><option value="">{t("studentWorks.allDomains")}</option>{choices.domains.map((value) => <option key={value}>{value}</option>)}</select>
            </label>}
            {choices.years.length > 0 && <label><span className="sr-only">{t("studentWorks.year")}</span>
              <select value={year} onChange={(event) => setYear(event.target.value)}><option value="">{t("studentWorks.allYears")}</option>{choices.years.map((value) => <option key={value}>{value}</option>)}</select>
            </label>}
            {choices.technologies.length > 0 && <label><span className="sr-only">{t("studentWorks.technology")}</span>
              <select value={technology} onChange={(event) => setTechnology(event.target.value)}><option value="">{t("studentWorks.allTechnologies")}</option>{choices.technologies.map((value) => <option key={value}>{value}</option>)}</select>
            </label>}
          </div>
        </section>}

        {loading ? <div className="sw-loading"><Loader size="lg" label={t("studentWorks.loading")} /></div>
          : error ? <div className="sw-empty" role="alert"><h2>{t("studentWorks.loadError")}</h2><p>{t("studentWorks.tryAgain")}</p></div>
            : items.length === 0 ? <div className="sw-empty"><span className="sw-empty__icon"><FiFileText /></span><h2>{t("studentWorks.noPublished")}</h2><p>{t(config.emptyKey)}</p></div>
              : filteredItems.length === 0 ? <div className="sw-empty"><span className="sw-empty__icon"><FiSearch /></span><h2>{t("studentWorks.noResults")}</h2><p>{t("studentWorks.changeFilters")}</p></div>
                : <div className="sw-grid">{filteredItems.map((work) => <Card key={work._id} work={work} kind={kind} t={t} />)}</div>}
      </main>
    </div>
  );
}

function WorkViewer({ work, t }) {
  const url = studentWorksService.fileUrl(work.viewer?.url);
  if (work.viewer?.type === "pdf") return <PdfViewer key={url} url={url} title={work.title} />;
  if (work.viewer?.type === "video") return <video className="sw-detail__video" controls preload="metadata" playsInline poster={workImage(work.thumbnail) || undefined} src={url}>{t("studentWorks.videoUnsupported")}</video>;
  return <div className="sw-detail__embed"><iframe src={work.viewer?.url} title={t("studentWorks.embedTitle", { title: work.title })} allow="autoplay; fullscreen" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" /></div>;
}

export function StudentWorkDetailPage({ kind }) {
  const { t } = useTranslation();
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const dialogRef = useRef(null);
  const requestKey = `${kind}:${id}`;
  const [result, setResult] = useState({ key: null, work: null });
  const loading = result.key !== requestKey;
  const work = loading ? null : result.work;
  const missing = !loading && !work;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const config = CONFIG[kind];

  useEffect(() => {
    let active = true;
    studentWorksService.get(id)
      .then(({ data }) => { if (active) setResult({ key: requestKey, work: data?.kind === kind ? data : null }); })
      .catch(() => { if (active) setResult({ key: requestKey, work: null }); });
    return () => { active = false; };
  }, [id, kind, requestKey]);

  useEffect(() => {
    if (!dialogOpen) return undefined;
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    if (!dialog.open) dialog.showModal();
    const close = () => setDialogOpen(false);
    dialog.addEventListener("close", close);
    return () => dialog.removeEventListener("close", close);
  }, [dialogOpen]);

  useDocumentMeta({
    title: work ? `${work.title} — 9antra.tn` : (!loading ? t("studentWorks.notFoundTitle") : undefined),
    description: work ? truncateForSEO(work.summary || t(config.descriptionKey)) : undefined,
    robots: missing ? NOINDEX_FOLLOW : undefined,
  });

  const handleDownload = async () => {
    if (!work) return;
    if (!user) { setDialogOpen(true); return; }
    setDownloading(true);
    setDownloadError("");
    try {
      const { data } = await studentWorksService.requestDownload(work._id);
      window.location.assign(data.type === "external" ? data.url : studentWorksService.fileUrl(data.url));
    } catch (error) {
      setDownloadError(error?.response?.data?.message || t("studentWorks.downloadError"));
      setDownloading(false);
    }
  };

  return (
    <div className="sw-page">
      <SiteNavbar />
      <main id="main-content" className="sw-main sw-main--detail" tabIndex="-1">
        {loading ? <div className="sw-loading"><Loader size="lg" label={t("studentWorks.loading")} /></div>
          : !work ? <div className="sw-empty" role="status"><span className="sw-empty__icon"><FiFileText /></span><h1>{t("studentWorks.notFoundTitle")}</h1><p>{t("studentWorks.notFoundDescription")}</p><Link className="sw-button" to={config.listPath}><FiArrowLeft /> {t("studentWorks.backToList")}</Link></div>
            : <>
              <nav className="sw-breadcrumb" aria-label={t("studentWorks.breadcrumb")}>
                <Link to="/">{t("studentWorks.home")}</Link><span aria-hidden="true">/</span><Link to={config.listPath}>{t(config.titleKey)}</Link><span aria-hidden="true">/</span><span aria-current="page">{work.title}</span>
              </nav>
              <article className="sw-detail">
                <header className="sw-detail__header">
                  <Link className="sw-detail__back" to={config.listPath}><FiArrowLeft /> {t("studentWorks.backToList")}</Link>
                  <span className="sw-card__badge sw-card__badge--detail">{kind === "presentation" ? t(CONFIG[kind].labelKey) : reportKindLabel(work, t)}</span>
                  <h1>{work.title}</h1>
                  <div className="sw-detail__facts">
                    {work.university && <span>{work.university}</span>}{work.year && <span>{work.year}</span>}{work.company && <span><FiBriefcase aria-hidden="true" /> {work.company}</span>}{work.domain && <span>{work.domain}</span>}
                  </div>
                  {work.technologies?.length > 0 && <ul className="sw-chips sw-detail__chips" aria-label={t("studentWorks.technologies")}>{work.technologies.map((technology) => <li key={technology}>{technology}</li>)}</ul>}
                  {work.summary && <p className="sw-detail__summary">{work.summary}</p>}
                </header>

                <WorkViewer work={work} t={t} />

                {kind === "report" && <div className="sw-download">
                  <div><strong>{t("studentWorks.downloadTitle")}</strong><p>{t("studentWorks.downloadHelp")}</p></div>
                  <button className="sw-button" type="button" onClick={handleDownload} disabled={downloading}><FiDownload aria-hidden="true" /> {downloading ? t("studentWorks.downloading") : t("studentWorks.download")}</button>
                  {downloadError && <p className="sw-download__error" role="alert">{downloadError}</p>}
                </div>}
              </article>
            </>}
      </main>

      <dialog className="sw-login-dialog" ref={dialogRef} aria-labelledby="sw-login-title" onClick={(event) => { if (event.target === dialogRef.current) dialogRef.current.close(); }}>
        <button className="sw-login-dialog__close" type="button" aria-label={t("studentWorks.close")} onClick={() => dialogRef.current?.close()}><FiX /></button>
        <span className="sw-empty__icon"><FiDownload /></span>
        <h2 id="sw-login-title">{t("studentWorks.loginToDownloadTitle")}</h2>
        <p>{t("studentWorks.loginToDownloadDescription")}</p>
        <div className="sw-login-dialog__actions">
          <button className="sw-button" type="button" onClick={() => { dialogRef.current?.close(); navigate("/register", { state: { from: `${location.pathname}${location.search}` } }); }}>{t("studentWorks.createAccount")}</button>
          <button className="sw-button sw-button--secondary" type="button" onClick={() => { dialogRef.current?.close(); navigate("/login", { state: { from: `${location.pathname}${location.search}` } }); }}>{t("studentWorks.login")}</button>
        </div>
      </dialog>
    </div>
  );
}
