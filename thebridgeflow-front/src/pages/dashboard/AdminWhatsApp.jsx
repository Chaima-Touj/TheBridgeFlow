import { useEffect, useState } from "react";
import { FiMessageCircle, FiUsers } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import { whatsappService } from "../../services/whatsapp.service.js";
import { resolveLocale } from "./candidatures/candidatesUtils.js";
import "./StudentDashboard.css";
import "./AdminFormations.css";
import "./AdminWhatsApp.css";

const EMPTY_COUNTS = { pending: 0, sending: 0, sent: 0, delivered: 0, read: 0, failed: 0, skipped: 0 };

function formatDate(value, locale) {
  if (!value) return "—";
  return new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

export default function AdminWhatsApp() {
  const { t, i18n } = useTranslation();
  const locale = resolveLocale(i18n.resolvedLanguage || i18n.language);
  const [dashboard, setDashboard] = useState({ campaigns: [], incoming: [], optedOut: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    whatsappService.getDashboard()
      .then(({ data }) => {
        if (active) {
          setDashboard({
            campaigns: data.campaigns || [],
            incoming: data.incoming || [],
            optedOut: data.optedOut || [],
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
              <section className="admin-whatsapp__section" aria-labelledby="admin-whatsapp-campaigns">
                <h2 id="admin-whatsapp-campaigns"><FiMessageCircle aria-hidden="true" />{t("adminWhatsApp.campaigns")}</h2>
                {dashboard.campaigns.length === 0 ? (
                  <p className="admin-whatsapp__empty">{t("adminWhatsApp.noCampaigns")}</p>
                ) : (
                  <div className="af-table-wrap">
                    <table className="af-table admin-whatsapp__table">
                      <thead>
                        <tr>
                          <th>{t("adminWhatsApp.article")}</th>
                          <th>{t("adminWhatsApp.sent")}</th>
                          <th>{t("adminWhatsApp.delivered")}</th>
                          <th>{t("adminWhatsApp.read")}</th>
                          <th>{t("adminWhatsApp.failed")}</th>
                          <th>{t("adminWhatsApp.pending")}</th>
                          <th>{t("adminWhatsApp.queuedAt")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.campaigns.map((campaign) => {
                          const counts = { ...EMPTY_COUNTS, ...campaign.counts };
                          return (
                            <tr key={campaign._id}>
                              <td className="admin-whatsapp__article">{campaign.title}</td>
                              <td>{counts.sent}</td>
                              <td>{counts.delivered}</td>
                              <td>{counts.read}</td>
                              <td>{counts.failed}</td>
                              <td>{counts.pending + counts.sending}</td>
                              <td>{formatDate(campaign.whatsappCampaignQueuedAt, locale)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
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
                        {dashboard.incoming.map((message) => (
                          <tr key={message._id}>
                            <td>{message.student?.name || "—"}</td>
                            <td dir="ltr">{message.phone}</td>
                            <td className="admin-whatsapp__message">{message.text || t("adminWhatsApp.nonTextMessage")}</td>
                            <td>{formatDate(message.receivedAt, locale)}</td>
                          </tr>
                        ))}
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
                          <th>{t("adminWhatsApp.optedOutAt")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.optedOut.map((student) => (
                          <tr key={student._id}>
                            <td>{student.name}</td>
                            <td dir="ltr">{student.phone}</td>
                            <td>{formatDate(student.whatsappOptOutAt, locale)}</td>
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
    </DashboardLayout>
  );
}
