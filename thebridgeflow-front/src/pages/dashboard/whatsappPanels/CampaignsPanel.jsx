import { useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import useNow from "../../../hooks/useNow.js";
import { normalizeWhatsAppStatusFilter } from "../../../utils/whatsappDisplay.js";
import SearchField from "../whatsappInbox/SearchField.jsx";
import useListKeyboard from "../whatsappInbox/useListKeyboard.js";
import CampaignDetail from "./CampaignDetail.jsx";
import { FilterChips, LoadError, RowsSkeleton, SendingQuota } from "./panelParts.jsx";
import {
  CAMPAIGN_FILTERS,
  campaignFilterCounts,
  campaignSegments,
  campaignTotals,
  filterCampaigns,
  formatDay,
  shortDateLabel,
} from "./panelUtils.js";
import usePanelSelection, { useDetailFocus } from "./usePanelSelection.js";

function CampaignRow({ campaign, selected, now, language, onOpen }) {
  const { t } = useTranslation();
  const totals = campaignTotals(campaign);
  // Pas encore mise en file : date de l'actualité, un jour sans heure.
  const queuedAt = campaign.whatsappCampaignQueuedAt;
  const date = queuedAt || campaign.publishedAt;
  const time = queuedAt ? shortDateLabel(queuedAt, now, language) : { kind: "date", text: formatDay(date, language) };
  const breakdown = ["sent", "delivered", "read"].map((key) => `${t(`adminWhatsApp.${key}`)} ${totals[key]}`).join(" · ");
  return (
    <li>
      <button
        type="button"
        className={`wac-row${selected ? " wac-row--selected" : ""}`}
        data-row-id={campaign._id}
        aria-current={selected ? "true" : undefined}
        onClick={() => onOpen(campaign._id)}
      >
        <span className="wac-row__line">
          <span className="wac-row__title" dir="auto" title={campaign.title}>{campaign.title}</span>
          <time className="wai-conv__time" dateTime={date || undefined}>
            {time.kind === "yesterday" ? t("adminWhatsApp.inbox.yesterday") : time.text}
          </time>
        </span>
        <span className="wac-row__line">
          <span className="wac-row__result">
            {totals.recipients > 0 ? (
              <Trans
                t={t}
                i18nKey="adminWhatsApp.panels.readOf"
                count={totals.read}
                values={{ total: totals.recipients }}
                components={{ b: <b /> }}
              />
            ) : t(campaign.whatsappCampaignQueuedAt ? "adminWhatsApp.panels.noRecipient" : "adminWhatsApp.notQueuedYet")}
          </span>
          {totals.pending > 0 && <span className="wai-tag wai-tag--pending">{t("adminWhatsApp.panels.pendingCount", { count: totals.pending })}</span>}
          {totals.failed > 0 && <span className="wai-tag wai-tag--unsubscribed">{t("adminWhatsApp.panels.failedCount", { count: totals.failed })}</span>}
        </span>
        {/* Mêmes trois teintes que les étapes du détail ; valeurs dans l'infobulle. */}
        <span className="wac-mini" title={totals.recipients > 0 ? breakdown : undefined} aria-hidden="true">
          {campaignSegments(campaign).map((part) => (
            <i key={part.key} className={`wac-fill--${part.key}`} style={{ flexGrow: part.value }} />
          ))}
        </span>
      </button>
    </li>
  );
}

/** Aucune campagne : comment en créer une, et l'état de l'envoi. */
function CampaignsEmpty({ sending, language }) {
  const { t } = useTranslation();
  return (
    <div className="wac-blank">
      <div className="wai-list__head"><h2 className="wai-list__title">{t("adminWhatsApp.tabs.campaigns")}</h2></div>
      <div className="wac-empty">
        <h3>{t("adminWhatsApp.panels.noCampaignTitle")}</h3>
        <p>{t("adminWhatsApp.panels.noCampaignText")}</p>
        <Link className="wai-btn wai-btn--primary" to="/dashboard/admin/news">{t("adminWhatsApp.panels.goToNews")}</Link>
      </div>
      <SendingQuota sending={sending} language={language} />
    </div>
  );
}

/**
 * Section « Campagnes » : liste des campagnes à gauche (état de l'envoi au
 * pied de la liste), résultats et étudiants de la campagne choisie à droite.
 * band : bandeau « envoi suspendu / ralenti / désactivé », ou null.
 */
export default function CampaignsPanel({ data, band, mobile, language }) {
  const { t } = useTranslation();
  const { campaigns, sending, loaded, error, reload } = data;
  const now = useNow();
  const panelRef = useRef(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const { searchRef, listRef, onListKeyDown, onSearchKeyDown } = useListKeyboard({ rowSelector: ".wac-row", search, onSearchChange: setSearch });
  const { searchParams, urlId, selectedId, open, close, setValues } = usePanelSelection({ param: "campaign", items: campaigns, mobile, reset: ["status"] });
  const status = normalizeWhatsAppStatusFilter(searchParams.get("status"));
  useDetailFocus({ panelRef, mobile, openId: urlId });

  if (loaded && !campaigns.length && !urlId) {
    return (
      <div className="wac">
        {band}
        <LoadError message={error} onRetry={reload} />
        <CampaignsEmpty sending={sending} language={language} />
      </div>
    );
  }

  const counts = campaignFilterCounts(campaigns);
  const shown = filterCampaigns(campaigns, { filter, query: search });
  const covered = mobile && Boolean(urlId);
  return (
    <div className="wac" ref={panelRef}>
      {!covered && band}
      <div className="wai">
        <aside className="wai-list" aria-label={t("adminWhatsApp.panels.campaignList")} inert={covered}>
          <div className="wai-list__head"><h2 className="wai-list__title">{t("adminWhatsApp.tabs.campaigns")}</h2></div>
          <div className="wai-list__top">
            <SearchField
              inputRef={searchRef}
              value={search}
              onChange={setSearch}
              onKeyDown={onSearchKeyDown}
              placeholder={t("adminWhatsApp.panels.searchCampaign")}
              label={t("adminWhatsApp.panels.searchCampaignLabel")}
              shortcut
            />
            <FilterChips
              label={t("adminWhatsApp.panels.filterCampaigns")}
              value={filter}
              onChange={setFilter}
              options={CAMPAIGN_FILTERS.map((key) => ({
                key,
                label: t(`adminWhatsApp.panels.campaignFilters.${key}`),
                count: key === "all" ? 0 : counts[key],
              }))}
            />
          </div>
          <LoadError message={error} onRetry={reload} />
          <div className="wai-list__scroll" aria-busy={!loaded && !error}>
            {!loaded && !error && <RowsSkeleton avatar={false} />}
            {loaded && shown.length === 0 && (
              <p className="wai-list__empty">{t(`adminWhatsApp.panels.${search.trim() ? "noCampaignMatch" : "noCampaignInFilter"}`)}</p>
            )}
            {shown.length > 0 && (
              <ul className="wai-list__items" ref={listRef} onKeyDown={onListKeyDown}>
                {shown.map((campaign) => (
                  <CampaignRow
                    key={campaign._id}
                    campaign={campaign}
                    selected={String(campaign._id) === selectedId}
                    now={now}
                    language={language}
                    onOpen={open}
                  />
                ))}
              </ul>
            )}
          </div>
          <SendingQuota sending={sending} language={language} />
        </aside>
        {selectedId ? (
          <CampaignDetail
            key={selectedId}
            campaignId={selectedId}
            campaign={campaigns.find((entry) => String(entry._id) === selectedId) || null}
            sending={sending}
            status={status}
            onStatusChange={(next) => setValues({ campaign: selectedId, status: next === "all" ? "" : next })}
            onBack={close}
            onTotals={data.syncTotals}
            onConsent={data.syncStudent}
            retry={data.retries[selectedId]}
            onRetryFailed={data.retryFailed}
            revision={data.revision}
            band={covered ? band : null}
            now={now}
            language={language}
          />
        ) : <section className="wai-thread wai-thread--empty wac-detail" aria-hidden="true" />}
      </div>
    </div>
  );
}
