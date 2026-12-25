import { useEffect, useState } from "react";
import { FiAlertTriangle, FiClock, FiMessageCircle, FiRefreshCw, FiUsers } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import { whatsappService } from "../../services/whatsapp.service.js";
import { formatWhatsAppPhone, whatsappConsentSourceKey } from "../../utils/whatsappDisplay.js";
import { resolveLocale } from "./candidatures/candidatesUtils.js";
import WhatsAppStudentConsent, { WhatsAppConsentBadge, WhatsAppResubscribeDialog } from "./WhatsAppStudentConsent.jsx";
import "./StudentDashboard.css";
import "./AdminFormations.css";
import "./AdminWhatsApp.css";

// Compteurs cumulés : un message lu compte aussi comme envoyé et délivré.
const EMPTY_TOTALS = { recipients: 0, sent: 0, delivered: 0, read: 0, failed: 0, pending: 0, skipped: 0 };
const COUNT_COLUMNS = ["sent", "delivered", "read", "failed", "pending"];

function campaignDetailPath(campaignId, status) {
  const base = `/dashboard/admin/whatsapp/campaigns/${encodeURIComponent(campaignId)}`;
  return status && status !== "all" ? `${base}?status=${status}` : base;
}

function formatDate(value, locale) {
  if (!value) return "—";
  return new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

// État de l'envoi : désactivé sur le serveur, suspendu après une erreur Meta
// globale (avec bouton de reprise), et plafond glissant de 24 h.
function SendingStatus({ sending, locale, resuming, resumeError, onResume }) {
  const { t } = useTranslation();
  if (!sending) return null;
  return (
    <section className="admin-whatsapp__section admin-whatsapp__status" aria-labelledby="admin-whatsapp-status">
      <h2 id="admin-whatsapp-status"><FiMessageCircle aria-hidden="true" />{t("adminWhatsApp.sendingTitle")}</h2>
      {!sending.enabled && (
        <p className="admin-whatsapp__alert" role="status">
          <FiAlertTriangle aria-hidden="true" />{t("adminWhatsApp.sendingDisabled")}
        </p>
      )}
      {!sending.paused && sending.throttledUntil && (
        <div className="admin-whatsapp__alert" role="status">
          <p>
            <FiAlertTriangle aria-hidden="true" />
            {t("adminWhatsApp.throttledUntil", { date: formatDate(sending.throttledUntil, locale) })}
          </p>
          {resumeError && <p className="admin-whatsapp__error-inline">{resumeError}</p>}
          <button type="button" className="btn btn-secondary" onClick={onResume} disabled={resuming}>
            {resuming ? t("adminWhatsApp.resuming") : t("adminWhatsApp.resumeNow")}
          </button>
        </div>
      )}
      {sending.paused && (
        <div className="admin-whatsapp__alert admin-whatsapp__alert--danger" role="alert">
          <p>
            <FiAlertTriangle aria-hidden="true" />
            {t("adminWhatsApp.pausedSince", { date: formatDate(sending.paused.pausedAt, locale) })}
          </p>
          <p className="admin-whatsapp__alert-details">
            {t("adminWhatsApp.pausedReason", {
              code: sending.paused.errorCode || "—",
              message: sending.paused.message || t("adminWhatsApp.pausedNoMessage"),
            })}
            {sending.paused.fbtraceId ? ` (fbtrace_id : ${sending.paused.fbtraceId})` : ""}
          </p>
          <p className="admin-whatsapp__alert-details">{t("adminWhatsApp.pausedHelp")}</p>
          {resumeError && <p className="admin-whatsapp__error-inline">{resumeError}</p>}
          <button type="button" className="btn btn-primary" onClick={onResume} disabled={resuming}>
            {resuming ? t("adminWhatsApp.resuming") : t("adminWhatsApp.resume")}
          </button>
        </div>
      )}
      <p className="admin-whatsapp__usage">
        {t("adminWhatsApp.dailyUsage", { used: sending.used ?? 0, limit: sending.dailyLimit ?? 250, pending: sending.pending ?? 0 })}
        {sending.remaining === 0 && sending.nextSlotAt
          ? ` ${t("adminWhatsApp.nextSlot", { date: formatDate(sending.nextSlotAt, locale) })}`
          : ""}
      </p>
    </section>
  );
}

export default function AdminWhatsApp() {
  const { t, i18n } = useTranslation();
  const locale = resolveLocale(i18n.resolvedLanguage || i18n.language);
  const [dashboard, setDashboard] = useState({ campaigns: [], incoming: [], optedOut: [], sending: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [resuming, setResuming] = useState(false);
  const [resumeError, setResumeError] = useState("");
  const [retrying, setRetrying] = useState("");
  const [retryMessage, setRetryMessage] = useState("");
  const [historyStudent, setHistoryStudent] = useState(null);
  const [resubscribeStudent, setResubscribeStudent] = useState(null);
  const navigate = useNavigate();

  // Statut changé depuis l'historique ou la fenêtre de réabonnement.
  const updateStudentStatus = (student) => {
    if (!student?._id) return;
    setDashboard((current) => ({
      ...current,
      optedOut: current.optedOut.map((entry) => (String(entry._id) === String(student._id)
        ? { ...entry, status: student.status, changedAt: new Date().toISOString(), lastEvent: { action: "resubscribed", source: "admin" } }
        : entry)),
    }));
  };

  const retryFailed = async (campaign) => {
    setRetrying(campaign._id);
    setRetryMessage("");
    try {
      const { data } = await whatsappService.retryFailed(campaign._id);
      const requeued = Number(data.requeued) || 0;
      const uncertain = Number(data.uncertain) || 0;
      setRetryMessage([
        t("adminWhatsApp.retryFailedDone", { count: requeued }),
        uncertain ? t("adminWhatsApp.retryFailedUncertain", { count: uncertain }) : "",
      ].filter(Boolean).join(" "));
      setDashboard((current) => ({
        ...current,
        campaigns: current.campaigns.map((entry) => (entry._id === campaign._id
          ? {
            ...entry,
            totals: {
              ...EMPTY_TOTALS,
              ...entry.totals,
              failed: Math.max(0, (entry.totals?.failed || 0) - requeued),
              pending: (entry.totals?.pending || 0) + requeued,
            },
          }
          : entry)),
      }));
    } catch (requestError) {
      setRetryMessage(requestError.response?.data?.message || t("adminWhatsApp.retryFailedError"));
    } finally {
      setRetrying("");
    }
  };

  const resume = async () => {
    setResuming(true);
    setResumeError("");
    try {
      const { data } = await whatsappService.resume();
      setDashboard((current) => ({ ...current, sending: data.sending || current.sending }));
    } catch (requestError) {
      setResumeError(requestError.response?.data?.message || t("adminWhatsApp.resumeError"));
    } finally {
      setResuming(false);
    }
  };

  useEffect(() => {
    let active = true;
    whatsappService.getDashboard()
      .then(({ data }) => {
        if (active) {
          setDashboard({
            campaigns: data.campaigns || [],
            incoming: data.incoming || [],
            optedOut: data.optedOut || [],
            sending: data.sending || null,
          });
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || t("adminWhatsApp.loadError"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t]);

  return (
    <DashboardLayout title={t("adminWhatsApp.title")} subtitle={t("adminWhatsApp.subtitle")}>
      <div className="sd-root admin-whatsapp">
        <div className="af-card">
          <div className="af-toolbar">
            <div>
              <h1 className="af-toolbar-title">{t("adminWhatsApp.title")}</h1>
              <p>{t("adminWhatsApp.subtitle")}</p>
            </div>
          </div>
          {error && <p className="admin-whatsapp__error" role="alert">{error}</p>}
          {loading ? (
            <div className="sd-skeleton" style={{ height: 220 }} />
          ) : (
            <>
              <SendingStatus
                sending={dashboard.sending}
                locale={locale}
                resuming={resuming}
                resumeError={resumeError}
                onResume={resume}
              />
              <section className="admin-whatsapp__section" aria-labelledby="admin-whatsapp-campaigns">
                <h2 id="admin-whatsapp-campaigns"><FiMessageCircle aria-hidden="true" />{t("adminWhatsApp.campaigns")}</h2>
                {dashboard.campaigns.length === 0 ? (
                  <p className="admin-whatsapp__empty">{t("adminWhatsApp.noCampaigns")}</p>
                ) : (
                  <>
                  {retryMessage && <p className="admin-whatsapp__usage" role="status">{retryMessage}</p>}
                  <div className="af-table-wrap">
                    <table className="af-table admin-whatsapp__table admin-whatsapp__campaigns">
                      <thead>
                        <tr>
                          <th>{t("adminWhatsApp.article")}</th>
                          <th>{t("adminWhatsApp.recipients")}</th>
                          <th>{t("adminWhatsApp.sent")}</th>
                          <th>{t("adminWhatsApp.delivered")}</th>
                          <th>{t("adminWhatsApp.read")}</th>
                          <th>{t("adminWhatsApp.failed")}</th>
                          <th>{t("adminWhatsApp.pending")}</th>
                          <th>{t("adminWhatsApp.queuedAt")}</th>
                          <th><span className="sr-only">{t("adminWhatsApp.actions")}</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.campaigns.map((campaign) => {
                          const totals = { ...EMPTY_TOTALS, ...campaign.totals };
                          const queued = Boolean(campaign.whatsappCampaignQueuedAt) || totals.recipients > 0;
                          return (
                            // Clic sur la ligne : détail de la campagne (liens accessibles au clavier dans les cellules).
                            <tr key={campaign._id} className="admin-whatsapp__row-link" onClick={() => navigate(campaignDetailPath(campaign._id))}>
                              <td className="admin-whatsapp__article">
                                <Link to={campaignDetailPath(campaign._id)} onClick={(event) => event.stopPropagation()}>{campaign.title}</Link>
                              </td>
                              <td>
                                {queued ? (
                                  <Link className="admin-whatsapp__count" to={campaignDetailPath(campaign._id)} onClick={(event) => event.stopPropagation()}>
                                    {totals.recipients}
                                  </Link>
                                ) : <span className="admin-whatsapp__muted" title={t("adminWhatsApp.notQueuedYet")}>—</span>}
                              </td>
                              {COUNT_COLUMNS.map((column) => (
                                <td key={column}>
                                  <Link
                                    className="admin-whatsapp__count"
                                    to={campaignDetailPath(campaign._id, column)}
                                    onClick={(event) => event.stopPropagation()}
                                    aria-label={t("adminWhatsApp.countLink", { count: totals[column], status: t(`adminWhatsApp.${column}`), title: campaign.title })}
                                  >
                                    {totals[column]}
                                  </Link>
                                </td>
                              ))}
                              <td>{formatDate(campaign.whatsappCampaignQueuedAt, locale)}</td>
                              <td>
                                {totals.failed > 0 && (
                                  <button
                                    type="button"
                                    className="btn btn-secondary admin-whatsapp__retry"
                                    onClick={(event) => { event.stopPropagation(); retryFailed(campaign); }}
                                    disabled={Boolean(retrying)}
                                  >
                                    {retrying === campaign._id ? t("adminWhatsApp.retrying") : t("adminWhatsApp.retryFailed")}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}
              </section>

              <section className="admin-whatsapp__section" aria-labelledby="admin-whatsapp-incoming">
                <h2 id="admin-whatsapp-incoming"><FiMessageCircle aria-hidden="true" />{t("adminWhatsApp.incoming")}</h2>
                {dashboard.incoming.length === 0 ? (
                  <p className="admin-whatsapp__empty">{t("adminWhatsApp.noIncoming")}</p>
                ) : (
                  <div className="af-table-wrap">
                    <table className="af-table admin-whatsapp__table">
                      <thead>
                        <tr>
                          <th>{t("adminWhatsApp.student")}</th>
                          <th>{t("adminWhatsApp.phone")}</th>
                          <th>{t("adminWhatsApp.message")}</th>
                          <th>{t("adminWhatsApp.receivedAt")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.incoming.map((message) => {
                          const replyTag = message.consentReply ? t(`adminWhatsApp.consentReply.${message.consentReply}`) : "";
                          // Réponse à un bouton : le texte reçu est déjà le libellé du bouton.
                          const showText = !replyTag || (message.text || "").trim().toLowerCase() !== replyTag.toLowerCase();
                          return (
                          <tr key={message._id}>
                            <td>{message.student?.name || "—"}</td>
                            <td dir="ltr">{formatWhatsAppPhone(message.phone)}</td>
                            <td className="admin-whatsapp__message">
                              {replyTag && <span className="badge badge-purple admin-whatsapp__reply-tag">{replyTag}</span>}
                              {showText && (message.text || t("adminWhatsApp.nonTextMessage"))}
                            </td>
                            <td>{formatDate(message.receivedAt, locale)}</td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="admin-whatsapp__section" aria-labelledby="admin-whatsapp-optouts">
                <h2 id="admin-whatsapp-optouts"><FiUsers aria-hidden="true" />{t("adminWhatsApp.optedOut")}</h2>
                {dashboard.optedOut.length === 0 ? (
                  <p className="admin-whatsapp__empty">{t("adminWhatsApp.noOptOuts")}</p>
                ) : (
                  <div className="af-table-wrap">
                    <table className="af-table admin-whatsapp__table">
                      <thead>
                        <tr>
                          <th>{t("adminWhatsApp.student")}</th>
                          <th>{t("adminWhatsApp.phone")}</th>
                          <th>{t("adminWhatsApp.status")}</th>
                          <th>{t("adminWhatsApp.lastChange")}</th>
                          <th><span className="sr-only">{t("adminWhatsApp.actions")}</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.optedOut.map((student) => (
                          <tr key={student._id}>
                            <td>{student.name}</td>
                            <td dir="ltr">{formatWhatsAppPhone(student.phone)}</td>
                            <td><WhatsAppConsentBadge status={student.status || "unsubscribed"} /></td>
                            <td className="admin-whatsapp__change">
                              <span>{formatDate(student.changedAt || student.whatsappOptOutAt, locale)}</span>
                              {student.lastEvent && (
                                <span className="admin-whatsapp__muted">
                                  {t(`adminWhatsApp.consentAction.${student.lastEvent.action}`, { defaultValue: student.lastEvent.action })}
                                  {" — "}
                                  {t(`adminWhatsApp.consentSource.${whatsappConsentSourceKey(student.lastEvent.source)}`)}
                                </span>
                              )}
                            </td>
                            <td>
                              <div className="admin-whatsapp__row-actions">
                                <button type="button" className="btn btn-secondary admin-whatsapp__retry" onClick={() => setHistoryStudent(student._id)}>
                                  <FiClock aria-hidden="true" /> {t("adminWhatsApp.history")}
                                </button>
                                {student.status !== "subscribed" && (
                                  <button type="button" className="btn btn-secondary admin-whatsapp__retry" onClick={() => setResubscribeStudent(student)}>
                                    <FiRefreshCw aria-hidden="true" /> {t("adminWhatsApp.resubscribe")}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
      {historyStudent && (
        <WhatsAppStudentConsent
          studentId={historyStudent}
          locale={locale}
          onClose={() => setHistoryStudent(null)}
          onChanged={updateStudentStatus}
        />
      )}
      {resubscribeStudent && (
        <WhatsAppResubscribeDialog
          student={resubscribeStudent}
          onClose={() => setResubscribeStudent(null)}
          onDone={(data) => {
            setResubscribeStudent(null);
            updateStudentStatus(data.student);
          }}
        />
      )}
    </DashboardLayout>
  );
}
