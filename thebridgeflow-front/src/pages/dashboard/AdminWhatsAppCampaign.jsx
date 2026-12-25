import { useEffect, useMemo, useState } from "react";
import { FiArrowLeft, FiChevronLeft, FiChevronRight, FiSearch } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Link, useParams, useSearchParams } from "react-router-dom";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import { whatsappService } from "../../services/whatsapp.service.js";
import {
  WHATSAPP_STATUS_BADGES,
  WHATSAPP_STATUS_FILTERS,
  formatWhatsAppPhone,
  normalizeWhatsAppStatusFilter,
  pageCount,
  whatsappErrorLabelKey,
  whatsappMessageStatusKey,
} from "../../utils/whatsappDisplay.js";
import { resolveLocale } from "./candidatures/candidatesUtils.js";
import WhatsAppStudentConsent, { WhatsAppConsentBadge } from "./WhatsAppStudentConsent.jsx";
import "./StudentDashboard.css";
import "./AdminFormations.css";
import "./AdminWhatsApp.css";

const PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 300;

function formatDate(value, locale) {
  if (!value) return "—";
  return new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

// Compteur affiché sur chaque filtre (cumulé, comme dans la liste des campagnes).
function filterCount(filter, totals) {
  if (!totals) return null;
  return filter === "all" ? totals.recipients : totals[filter];
}

export default function AdminWhatsAppCampaign() {
  const { t, i18n } = useTranslation();
  const locale = resolveLocale(i18n.resolvedLanguage || i18n.language);
  const { newsId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = normalizeWhatsAppStatusFilter(searchParams.get("status"));
  const query = searchParams.get("q") || "";
  const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
  const [search, setSearch] = useState(query);
  // Résultat de la dernière requête et ses paramètres : chargement en cours tant
  // que la clé affichée n'est pas celle des filtres actuels.
  const requestKey = `${newsId}|${status}|${query}|${page}`;
  const [state, setState] = useState({ key: "", error: "", data: null });
  const loading = state.key !== requestKey;
  const [consentStudent, setConsentStudent] = useState(null);

  // Met à jour l'URL (filtre partageable). Part de l'adresse actuelle du
  // navigateur : la navigation précédente (clic sur un filtre) peut ne pas
  // être encore rendue quand la recherche différée s'applique.
  const updateParams = (changes) => {
    setSearchParams(() => {
      const next = new URLSearchParams(window.location.search);
      for (const [key, value] of Object.entries(changes)) {
        if (value === "" || value === null || value === undefined || (key === "status" && value === "all") || (key === "page" && value === 1)) next.delete(key);
        else next.set(key, String(value));
      }
      return next;
    }, { replace: true });
  };

  // Recherche par nom ou numéro, appliquée après une courte pause de frappe.
  useEffect(() => {
    if (search.trim() === query) return undefined;
    const timer = setTimeout(() => updateParams({ q: search.trim(), page: 1 }), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, query]);

  useEffect(() => {
    let active = true;
    whatsappService.getCampaignMessages(newsId, {
      status: status === "all" ? undefined : status,
      q: query || undefined,
      page,
      limit: PAGE_SIZE,
    })
      .then(({ data }) => { if (active) setState({ key: requestKey, error: "", data }); })
      .catch((requestError) => {
        if (active) setState({ key: requestKey, error: requestError.response?.data?.message || t("adminWhatsApp.detailLoadError"), data: null });
      });
    return () => { active = false; };
  }, [newsId, status, query, page, requestKey, t]);

  const data = state.data;
  const pages = useMemo(() => pageCount(data?.total, data?.limit || PAGE_SIZE), [data]);

  const updateConsent = (student) => {
    setState((current) => (current.data
      ? {
        ...current,
        data: {
          ...current.data,
          rows: current.data.rows.map((row) => (String(row.student) === String(student._id) ? { ...row, consentStatus: student.status } : row)),
        },
      }
      : current));
  };

  return (
    <DashboardLayout title={t("adminWhatsApp.detailTitle")} subtitle={data?.news?.title || ""}>
      <div className="sd-root admin-whatsapp">
        <div className="af-card">
          <div className="af-toolbar">
            <div>
              <Link to="/dashboard/admin/whatsapp" className="admin-whatsapp__back">
                <FiArrowLeft aria-hidden="true" /> {t("adminWhatsApp.backToCampaigns")}
              </Link>
              <h1 className="af-toolbar-title">{data?.news?.title || t("adminWhatsApp.detailTitle")}</h1>
              {data?.news && (
                <p>{t("adminWhatsApp.detailSubtitle", { count: data.totals?.recipients ?? 0, date: formatDate(data.news.whatsappCampaignQueuedAt || data.news.publishedAt, locale) })}</p>
              )}
            </div>
          </div>

          <div className="admin-whatsapp__section admin-whatsapp__filters">
            <div className="admin-whatsapp__chips" role="group" aria-label={t("adminWhatsApp.filterByStatus")}>
              {WHATSAPP_STATUS_FILTERS.map((filter) => {
                const count = filterCount(filter, data?.totals);
                return (
                  <button
                    key={filter}
                    type="button"
                    className={`admin-whatsapp__chip${status === filter ? " admin-whatsapp__chip--active" : ""}`}
                    aria-pressed={status === filter}
                    onClick={() => updateParams({ status: filter, page: 1 })}
                  >
                    {t(`adminWhatsApp.filters.${filter}`)}
                    {count !== null && count !== undefined && <span className="admin-whatsapp__chip-count">{count}</span>}
                  </button>
                );
              })}
            </div>
            <label className="admin-whatsapp__search">
              <FiSearch aria-hidden="true" />
              <span className="sr-only">{t("adminWhatsApp.searchLabel")}</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("adminWhatsApp.searchPlaceholder")}
                maxLength={100}
              />
            </label>
          </div>

          {state.error && <p className="admin-whatsapp__error" role="alert">{state.error}</p>}
          {loading && !data ? (
            <div className="sd-skeleton" style={{ height: 260, margin: 20 }} />
          ) : data && (
            <div className="admin-whatsapp__section">
              {data.rows.length === 0 ? (
                <p className="admin-whatsapp__empty">{t("adminWhatsApp.noRecipients")}</p>
              ) : (
                <div className="af-table-wrap" aria-busy={loading}>
                  <table className="af-table admin-whatsapp__table">
                    <thead>
                      <tr>
                        <th>{t("adminWhatsApp.student")}</th>
                        <th>{t("adminWhatsApp.phone")}</th>
                        <th>{t("adminWhatsApp.status")}</th>
                        <th>{t("adminWhatsApp.lastStatusAt")}</th>
                        <th>{t("adminWhatsApp.error")}</th>
                        <th>{t("adminWhatsApp.subscription")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.map((row) => {
                        const statusKey = whatsappMessageStatusKey(row.status);
                        const errorKey = whatsappErrorLabelKey(row.errorCode);
                        return (
                          <tr key={row._id}>
                            <td>
                              <button type="button" className="admin-whatsapp__link" onClick={() => setConsentStudent(row.student)}>
                                {row.name || "—"}
                              </button>
                            </td>
                            <td dir="ltr">{formatWhatsAppPhone(row.phone)}</td>
                            <td>
                              <span className={`badge ${WHATSAPP_STATUS_BADGES[statusKey]}`}>{t(`adminWhatsApp.messageStatus.${statusKey}`)}</span>
                            </td>
                            <td>{formatDate(row.statusAt, locale)}</td>
                            <td className="admin-whatsapp__error-cell">
                              {row.errorCode ? (
                                <>
                                  <strong>{t(`adminWhatsApp.errors.${errorKey}`)}</strong>
                                  <span className="admin-whatsapp__muted">
                                    {t("adminWhatsApp.errorCode", { code: row.errorCode })}
                                    {row.errorMessage ? ` — ${row.errorMessage}` : ""}
                                  </span>
                                </>
                              ) : "—"}
                            </td>
                            <td><WhatsAppConsentBadge status={row.consentStatus} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {data && data.total > (data.limit || PAGE_SIZE) && (
            <div className="af-pagination">
              <span className="admin-whatsapp__muted">{t("adminWhatsApp.pageOf", { page, pages, total: data.total })}</span>
              <div className="admin-whatsapp__pager">
                <button type="button" className="af-page-nav" disabled={page <= 1} onClick={() => updateParams({ page: page - 1 })}>
                  <FiChevronLeft aria-hidden="true" /> {t("adminWhatsApp.previous")}
                </button>
                <button type="button" className="af-page-nav" disabled={page >= pages} onClick={() => updateParams({ page: page + 1 })}>
                  {t("adminWhatsApp.next")} <FiChevronRight aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      {consentStudent && (
        <WhatsAppStudentConsent
          studentId={consentStudent}
          locale={locale}
          onClose={() => setConsentStudent(null)}
          onChanged={updateConsent}
        />
      )}
    </DashboardLayout>
  );
}
