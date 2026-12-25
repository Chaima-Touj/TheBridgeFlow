import { useEffect, useRef, useState } from "react";
import { FiAlertCircle, FiArrowLeft, FiCheckCircle, FiExternalLink, FiRefreshCw } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { whatsappService } from "../../../services/whatsapp.service.js";
import { formatWhatsAppPhone, whatsappErrorLabelKey, whatsappMessageStatusKey } from "../../../utils/whatsappDisplay.js";
import { startVisiblePolling } from "../../../utils/visiblePolling.js";
import WhatsAppStudentConsent from "../WhatsAppStudentConsent.jsx";
import SearchField from "../whatsappInbox/SearchField.jsx";
import { nextPageNumber } from "../whatsappInbox/inboxUtils.js";
import { ConsentTag, FilterChips, LoadError, RowsSkeleton, StatusMark, StudentAvatar } from "./panelParts.jsx";
import {
  RECIPIENTS_PAGE_SIZE,
  appendRecipients,
  campaignTotals,
  formatDayTime,
  mergeRecipients,
  refreshPlan,
  retryStillCurrent,
  shortDateLabel,
  stepRate,
} from "./panelUtils.js";

const REFRESH_MS = 30_000;
const SEARCH_DELAY_MS = 300;
const EMPTY_LIST = { key: "", rows: [], total: 0, news: null, totals: null, error: "", notFound: false };
// Filtres des étudiants : dans l'ordre des étapes, puis les autres cas.
const FILTER_ORDER = ["all", "sent", "delivered", "read", "failed", "pending", "skipped"];
// Étape → étape précédente, qui sert de base au taux affiché.
const STEPS = [["recipients", null], ["sent", "recipients"], ["delivered", "sent"], ["read", "delivered"]];

/** Une étape de l'envoi : nombre, barre par rapport aux destinataires, taux par rapport à l'étape précédente. */
function Step({ name, base, totals, pressed, onSelect }) {
  const { t } = useTranslation();
  const value = totals[name];
  const rate = base ? stepRate(value, totals[base]) : null;
  const share = totals.recipients > 0 ? (value / totals.recipients) * 100 : 0;
  return (
    <button type="button" className={`wac-step${pressed ? " wac-step--on" : ""}`} aria-pressed={pressed} onClick={onSelect}>
      <span className="wac-step__label"><StatusMark status={name} />{t(`adminWhatsApp.${name}`)}</span>
      <span className="wac-step__num">{value}</span>
      <span className="wac-step__bar" aria-hidden="true"><i className={`wac-fill--${name}`} style={{ inlineSize: `${share}%` }} /></span>
      <span className="wac-step__rate">{rate && t(`adminWhatsApp.panels.${rate.kind}.${name}`, { ...rate, count: rate.base })}</span>
    </button>
  );
}

/** Raison d'un échec et son code ; le message de Meta aussi quand la raison n'est pas connue. */
function describeFailure({ errorCode, errorMessage }, t) {
  const label = whatsappErrorLabelKey(errorCode);
  const reason = `${t(`adminWhatsApp.errors.${label}`)} (${errorCode})`;
  const title = errorMessage ? `${reason} — ${errorMessage}` : reason;
  return { text: label === "unknown" ? title : reason, title };
}

function RecipientRow({ row, now, language, onOpen }) {
  const { t } = useTranslation();
  const status = whatsappMessageStatusKey(row.status);
  const time = shortDateLabel(row.statusAt, now, language);
  const failure = row.errorCode ? describeFailure(row, t) : null;
  const content = (
    <>
      <StudentAvatar name={row.name} />
      <span className="wac-person__body">
        <span className="wac-person__line">
          <span className="wac-person__name" dir="auto">{row.name || t("adminWhatsApp.panels.deletedStudent")}</span>
          {row.consentStatus && row.consentStatus !== "subscribed" && (
            // « En attente » seul se confondrait avec le statut du message.
            <ConsentTag status={row.consentStatus} label={row.consentStatus === "pending" ? t("adminWhatsApp.inbox.optedOutBadge") : ""} />
          )}
          <span className="wac-person__status"><StatusMark status={status} />{t(`adminWhatsApp.messageStatus.${status}`)}</span>
        </span>
        <span className="wac-person__line wac-person__line--sub">
          <span dir="ltr">{formatWhatsAppPhone(row.phone)}</span>
          <time className="wai-conv__time" dateTime={row.statusAt || undefined} title={formatDayTime(row.statusAt, language)}>
            {time.kind === "yesterday" ? t("adminWhatsApp.inbox.yesterday") : time.text}
          </time>
        </span>
        {failure && <span className="wac-person__why" title={failure.title}>{failure.text}</span>}
      </span>
    </>
  );
  // Compte supprimé depuis : pas de fiche à ouvrir.
  if (!row.consentStatus) return <li><div className="wac-person wac-person--static">{content}</div></li>;
  return <li><button type="button" className="wac-person" onClick={() => onOpen(row.student)}>{content}</button></li>;
}

/** Bilan d'une relance : messages remis en file, puis pourquoi les autres échecs restent. */
function RetryResult({ outcome, resultRef }) {
  const { t } = useTranslation();
  const reasons = [
    outcome.uncertain > 0 && t("adminWhatsApp.panels.retry.uncertain", { count: outcome.uncertain }),
    outcome.refused > 0 && t("adminWhatsApp.panels.retry.refused", { count: outcome.refused }),
  ].filter(Boolean);
  const Icon = outcome.requeued ? FiCheckCircle : FiAlertCircle;
  return (
    <div className={`wac-out__done${outcome.requeued ? "" : " wac-out__done--none"}`} role="status" tabIndex={-1} ref={resultRef}>
      <Icon aria-hidden="true" />
      <p>
        <strong>{outcome.requeued ? t("adminWhatsApp.panels.retry.requeued", { count: outcome.requeued }) : t("adminWhatsApp.panels.retry.nothing")}</strong>
        {reasons.length > 0 && <><br />{`${t("adminWhatsApp.panels.retry.remaining", { count: outcome.remaining })} ${reasons.join(" · ")}`}</>}
      </p>
    </div>
  );
}

/**
 * Détail d'une campagne : étapes de l'envoi, échecs à relancer, étudiants
 * ciblés (filtre de statut dans l'URL, recherche, pages de 50).
 * campaign : ligne de la liste, null si la campagne n'y est pas (lien ancien).
 */
export default function CampaignDetail({
  campaignId,
  campaign,
  sending,
  status,
  onStatusChange,
  onBack,
  onTotals,
  onConsent,
  retry,
  onRetryFailed,
  revision,
  band,
  now,
  language,
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const listKey = `${status}|${query}`;
  const [list, setList] = useState(EMPTY_LIST);
  const loading = list.key !== listKey;
  const [reloadToken, setReloadToken] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [studentId, setStudentId] = useState(null);
  const shownRef = useRef({ key: "", count: 0 });
  const resultRef = useRef(null);
  const scrollRef = useRef(null);
  const peopleRef = useRef(null);
  const retriedRef = useRef(false);

  useEffect(() => { shownRef.current = { key: list.key, count: list.rows.length }; }, [list]);

  // Recherche appliquée après une courte pause de frappe.
  useEffect(() => {
    const value = search.trim();
    if (value === query) return undefined;
    const timer = setTimeout(() => setQuery(value), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search, query]);

  // Première page, puis rafraîchissement toutes les 30 s des lignes affichées.
  // Une réponse d'un ancien filtre est ignorée (active = false).
  useEffect(() => {
    let active = true;
    let inFlight = false;
    const load = () => {
      if (inFlight) return;
      inFlight = true;
      const shown = shownRef.current.key === listKey ? shownRef.current.count : 0;
      const plan = refreshPlan(shown);
      const filters = { status: status === "all" ? undefined : status, q: query || undefined, limit: plan.limit };
      Promise.all(Array.from({ length: plan.pages }, (_, index) => whatsappService.getCampaignMessages(campaignId, { ...filters, page: index + 1 })))
        .then((answers) => {
          if (!active) return;
          const { data } = answers[0];
          const fresh = answers
            .reduce((rows, answer) => appendRecipients(rows, Array.isArray(answer.data?.rows) ? answer.data.rows : []), [])
            .slice(0, plan.rows);
          setMoreError("");
          setList((current) => ({
            key: listKey,
            // « Charger plus » a répondu entre-temps : ses lignes restent, le prochain passage les met à jour.
            rows: current.key === listKey && current.rows.length > plan.rows ? mergeRecipients(current.rows, fresh) : fresh,
            total: Number(data?.total) || 0,
            news: data?.news || null,
            totals: data?.totals || null,
            error: "",
            notFound: false,
          }));
          onTotals(campaignId, data?.totals);
        })
        .catch((error) => {
          if (!active) return;
          const message = error?.response?.data?.message || t("adminWhatsApp.detailLoadError");
          setList((current) => ({
            ...current,
            ...(current.key === listKey ? {} : { key: listKey, rows: [], total: 0 }),
            error: message,
            notFound: error?.response?.status === 404,
          }));
        })
        .finally(() => { inFlight = false; });
    };
    const stop = startVisiblePolling(load, REFRESH_MS, { immediate: true });
    return () => {
      active = false;
      stop();
    };
  }, [campaignId, status, query, listKey, revision, reloadToken, onTotals, t]);

  // Le bouton « Relancer » disparaît avec son résultat : le clavier passe au bilan.
  const outcome = retry?.outcome || null;
  useEffect(() => {
    if (!outcome || !retriedRef.current) return;
    retriedRef.current = false;
    resultRef.current?.focus({ preventScroll: true });
  }, [outcome]);

  const loadMore = () => {
    setLoadingMore(true);
    setMoreError("");
    whatsappService.getCampaignMessages(campaignId, {
      status: status === "all" ? undefined : status,
      q: query || undefined,
      page: nextPageNumber(list.rows.length, RECIPIENTS_PAGE_SIZE),
      limit: RECIPIENTS_PAGE_SIZE,
    })
      .then(({ data }) => {
        setList((current) => (current.key === listKey
          ? { ...current, rows: appendRecipients(current.rows, Array.isArray(data?.rows) ? data.rows : []), total: Number(data?.total) || current.total }
          : current));
      })
      .catch(() => {
        // Le filtre a changé entre-temps : cette erreur ne concerne plus la liste affichée.
        if (shownRef.current.key === listKey) setMoreError(t("adminWhatsApp.panels.moreError"));
      })
      .finally(() => setLoadingMore(false));
  };

  const news = campaign || list.news;
  const title = news?.title || "";
  const known = Boolean(campaign || list.totals);
  const totals = campaignTotals(campaign || { totals: list.totals });
  const retried = retryStillCurrent(outcome, totals.failed) ? outcome : null;
  const filters = FILTER_ORDER
    .filter((key) => key === "all" || key === status || totals[key] > 0)
    .map((key) => ({ key, label: t(`adminWhatsApp.filters.${key}`) }));
  const reload = () => setReloadToken((value) => value + 1);

  // Filtre choisi en haut du détail : sur un petit écran, la liste des étudiants
  // est plus bas, on la fait monter pour montrer le résultat.
  const filterFromTop = (next) => {
    onStatusChange(next);
    const box = scrollRef.current?.getBoundingClientRect();
    const head = peopleRef.current?.getBoundingClientRect();
    if (box && head && head.bottom + 80 > box.bottom) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      scrollRef.current.scrollBy({ top: head.top - box.top, behavior: smooth ? "smooth" : "auto" });
    }
  };

  const fact = (key, text) => totals[key] > 0 && (
    <button type="button" className={`wac-fact wac-fact--${key}`} aria-pressed={status === key} onClick={() => filterFromTop(status === key ? "all" : key)}>
      <StatusMark status={key} />{text}
    </button>
  );

  return (
    <section className="wai-thread wac-detail" aria-label={title || t("adminWhatsApp.detailTitle")}>
      <header className="wai-thread__head">
        <button type="button" className="wai-icon-btn wai-thread__back" onClick={onBack} aria-label={t("adminWhatsApp.backToCampaigns")}>
          <FiArrowLeft className="wai-rtl-flip" aria-hidden="true" />
        </button>
        <div className="wai-thread__who">
          <h2 className="wac-detail__title"><bdi>{title || (list.notFound ? t("adminWhatsApp.detailTitle") : "…")}</bdi></h2>
          {news && (
            <p className="wai-thread__sub">
              {news.whatsappCampaignQueuedAt
                ? t("adminWhatsApp.panels.queuedOn", { date: formatDayTime(news.whatsappCampaignQueuedAt, language) })
                : t("adminWhatsApp.notQueuedYet")}
            </p>
          )}
        </div>
        {/* Un brouillon n'a pas de page publique (les anciennes actualités n'ont pas de statut). */}
        {news && news.status !== "draft" && (
          <Link
            className="wai-icon-btn"
            to={`/blog/${campaignId}`}
            target="_blank"
            rel="noopener noreferrer"
            title={t("adminWhatsApp.panels.viewNews")}
            aria-label={t("adminWhatsApp.panels.viewNews")}
          >
            <FiExternalLink aria-hidden="true" />
          </Link>
        )}
      </header>

      <div className="wac-detail__scroll" ref={scrollRef}>
        <div className="wac-detail__body">
          {band}
          {known && !list.notFound && (
            <>
              <div className="wac-steps" role="group" aria-label={t("adminWhatsApp.panels.steps")}>
                {STEPS.map(([name, base]) => {
                  // « Destinataires » = tous les statuts : rien à mettre en évidence.
                  const all = name === "recipients";
                  return (
                    <Step
                      key={name}
                      name={name}
                      base={base}
                      totals={totals}
                      pressed={all ? undefined : status === name}
                      onSelect={() => filterFromTop(all ? "all" : name)}
                    />
                  );
                })}
              </div>
              {totals.recipients > 0 && (
                <div className="wac-out">
                  <div className="wac-out__facts">
                    {fact("failed", t("adminWhatsApp.panels.failedCount", { count: totals.failed }))
                      || <span className="wac-fact wac-fact--ok"><FiCheckCircle aria-hidden="true" />{t("adminWhatsApp.panels.noFailure")}</span>}
                    {fact("pending", t("adminWhatsApp.panels.pendingCount", { count: totals.pending }))}
                    {fact("skipped", t("adminWhatsApp.panels.skippedCount", { count: totals.skipped }))}
                  </div>
                  {totals.failed > 0 && !retried && (
                    <>
                      <button
                        type="button"
                        className="wai-btn wai-btn--primary wac-out__btn"
                        disabled={Boolean(retry?.running)}
                        onClick={() => {
                          retriedRef.current = true;
                          onRetryFailed(campaignId, totals.failed);
                        }}
                      >
                        <FiRefreshCw aria-hidden="true" />
                        {retry?.running ? t("adminWhatsApp.retrying") : t("adminWhatsApp.retryFailed")}
                      </button>
                      {retry?.error
                        ? <p className="wac-out__note wac-out__note--error" role="alert">{retry.error}</p>
                        : <p className="wac-out__note">{t(`adminWhatsApp.panels.retry.${sending?.paused || sending?.enabled === false ? "hintStopped" : "hint"}`)}</p>}
                    </>
                  )}
                  {retried && <RetryResult outcome={retried} resultRef={resultRef} />}
                </div>
              )}
            </>
          )}

          {list.notFound ? (
            <p className="wai-list__empty" role="alert">{list.error}</p>
          ) : (
            <>
              <div className="wac-people__head" ref={peopleRef}>
                <h3>{t("adminWhatsApp.panels.students")}{!loading && !(list.error && list.rows.length === 0) && <> <span>{list.total}</span></>}</h3>
                <SearchField
                  value={search}
                  onChange={setSearch}
                  placeholder={t("adminWhatsApp.searchPlaceholder")}
                  label={t("adminWhatsApp.searchLabel")}
                />
                <FilterChips options={filters} value={status} onChange={onStatusChange} label={t("adminWhatsApp.filterByStatus")} />
              </div>
              <div className="wac-people__list" aria-busy={loading}>
                <LoadError message={list.error} onRetry={reload} />
                {loading && list.rows.length === 0 && <RowsSkeleton />}
                {!loading && !list.error && list.rows.length === 0 && (
                  <p className="wai-list__empty">{t(totals.recipients > 0 ? "adminWhatsApp.noRecipients" : "adminWhatsApp.panels.noRecipient")}</p>
                )}
                {list.rows.length > 0 && (
                  <ul className="wac-people">
                    {list.rows.map((row) => <RecipientRow key={row._id} row={row} now={now} language={language} onOpen={setStudentId} />)}
                  </ul>
                )}
                {!loading && list.total > list.rows.length && list.rows.length > 0 && (
                  <div className="wac-more">
                    <span role={moreError ? "alert" : undefined}>
                      {moreError || t("adminWhatsApp.panels.shownOf", { shown: list.rows.length, total: list.total })}
                    </span>
                    <button type="button" className="wai-btn" onClick={loadMore} disabled={loadingMore}>
                      {loadingMore ? t("adminWhatsApp.inbox.loadingMore") : t("adminWhatsApp.inbox.loadMore")}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {studentId && (
        <WhatsAppStudentConsent
          studentId={studentId}
          language={language}
          onClose={() => setStudentId(null)}
          onChanged={(consent) => {
            reload();
            onConsent(consent);
          }}
        />
      )}
    </section>
  );
}
