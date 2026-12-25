import { useRef } from "react";
import { FiList, FiMessageCircle, FiUsers } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import { DASHBOARD_MOBILE_BREAKPOINT } from "../../constants/breakpoints.js";
import useMediaQuery from "../../hooks/useMediaQuery.js";
import useWhatsAppUnread from "../../hooks/useWhatsAppUnread.js";
import WhatsAppInbox from "./whatsappInbox/WhatsAppInbox.jsx";
import { WHATSAPP_TABS, normalizeWhatsAppTab } from "./whatsappInbox/inboxUtils.js";
import CampaignsPanel from "./whatsappPanels/CampaignsPanel.jsx";
import OptOutsPanel from "./whatsappPanels/OptOutsPanel.jsx";
import { LoadError, SendingBand } from "./whatsappPanels/panelParts.jsx";
import { sectionParams } from "./whatsappPanels/panelUtils.js";
import useWhatsAppDashboard from "./whatsappPanels/useWhatsAppDashboard.js";
import "./AdminWhatsApp.css";
import "./whatsappPanels/WhatsAppPanels.css";

const TAB_ICONS = { conversations: FiMessageCircle, campaigns: FiList, optouts: FiUsers };

export default function AdminWhatsApp() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage || i18n.language;
  const mobile = useMediaQuery(`(max-width: ${DASHBOARD_MOBILE_BREAKPOINT}px)`);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = normalizeWhatsAppTab(searchParams.get("tab"));
  const data = useWhatsAppDashboard({ live: tab !== "conversations" });
  const unreadConversations = useWhatsAppUnread();
  const tabRefs = useRef({});

  // Onglet dans l'URL (?tab=…). Part de l'adresse actuelle du navigateur : les
  // transitions de React Router peuvent laisser searchParams en retard.
  const selectTab = (next, { focus = false } = {}) => {
    if (next !== tab) {
      setSearchParams(() => sectionParams(new URLSearchParams(window.location.search), next), { replace: true });
    }
    if (focus) tabRefs.current[next]?.focus();
  };

  // Barre verticale (ordinateur) ou en bas (mobile) : flèches haut / bas et
  // gauche / droite (inversées en arabe), Début / Fin.
  const onTabKeyDown = (event) => {
    const index = WHATSAPP_TABS.indexOf(tab);
    const step = document.documentElement.dir === "rtl" ? -1 : 1;
    let next = null;
    if (event.key === "ArrowRight") next = index + step;
    else if (event.key === "ArrowLeft") next = index - step;
    else if (event.key === "ArrowDown") next = index + 1;
    else if (event.key === "ArrowUp") next = index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = WHATSAPP_TABS.length - 1;
    if (next === null) return;
    event.preventDefault();
    selectTab(WHATSAPP_TABS[(next + WHATSAPP_TABS.length) % WHATSAPP_TABS.length], { focus: true });
  };

  // Envoi suspendu, ralenti ou désactivé : sous le titre de la liste
  // (Conversations) ou en haut de la section « Campagnes ».
  const band = (
    <SendingBand
      sending={data.sending}
      language={language}
      resuming={data.resuming}
      resumeError={data.resumeError}
      onResume={data.resume}
    />
  );

  return (
    <DashboardLayout title={t("adminWhatsApp.title")} subtitle={t("adminWhatsApp.subtitle")}>
      <div className="admin-whatsapp">
        <div className={`admin-whatsapp__shell admin-whatsapp__shell--${tab}`}>
          <div className="admin-whatsapp__rail" role="tablist" aria-label={t("adminWhatsApp.tabs.label")}>
            {WHATSAPP_TABS.map((key) => {
              const Icon = TAB_ICONS[key];
              const selected = tab === key;
              const label = t(`adminWhatsApp.tabs.${key}`);
              return (
                <button
                  key={key}
                  ref={(element) => { tabRefs.current[key] = element; }}
                  type="button"
                  role="tab"
                  id={`admin-whatsapp-tab-${key}`}
                  aria-selected={selected}
                  aria-controls={`admin-whatsapp-panel-${key}`}
                  tabIndex={selected ? 0 : -1}
                  title={label}
                  className={`admin-whatsapp__tab${selected ? " admin-whatsapp__tab--active" : ""}`}
                  onClick={() => selectTab(key)}
                  onKeyDown={onTabKeyDown}
                >
                  <span className="admin-whatsapp__tab-icon">
                    <Icon aria-hidden="true" />
                    {key === "conversations" && unreadConversations > 0 && (
                      <span className="admin-whatsapp__tab-count" aria-hidden="true">{unreadConversations > 99 ? "99+" : unreadConversations}</span>
                    )}
                  </span>
                  <span className="admin-whatsapp__tab-label">{label}</span>
                  {key === "conversations" && unreadConversations > 0 && (
                    <span className="sr-only">{t("adminWhatsApp.tabs.unread", { count: unreadConversations })}</span>
                  )}
                </button>
              );
            })}
          </div>
          <div
            className="admin-whatsapp__panel"
            role="tabpanel"
            id={`admin-whatsapp-panel-${tab}`}
            aria-labelledby={`admin-whatsapp-tab-${tab}`}
          >
            {tab === "conversations" && (
              <WhatsAppInbox banner={<><LoadError message={data.error} onRetry={data.reload} />{band}</>} />
            )}
            {tab === "campaigns" && <CampaignsPanel data={data} band={band} mobile={mobile} language={language} />}
            {tab === "optouts" && <OptOutsPanel data={data} mobile={mobile} language={language} />}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
