import { useEffect, useRef, useState } from "react";
import { FiArrowLeft, FiInfo, FiMessageCircle, FiRefreshCw } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import useNow from "../../../hooks/useNow.js";
import { whatsappService } from "../../../services/whatsapp.service.js";
import { formatWhatsAppPhone } from "../../../utils/whatsappDisplay.js";
import { WhatsAppResubscribeDialog } from "../WhatsAppStudentConsent.jsx";
import SearchField from "../whatsappInbox/SearchField.jsx";
import { durationLabel } from "../whatsappInbox/inboxUtils.js";
import useListKeyboard from "../whatsappInbox/useListKeyboard.js";
import { ConsentTag, ConsentTimeline, FilterChips, LoadError, RowsSkeleton, StudentAvatar } from "./panelParts.jsx";
import {
  OPT_OUT_FILTERS,
  conversationPath,
  filterOptOuts,
  formatDayTime,
  optOutFilterCounts,
  optOutFromConsent,
  optOutLead,
  optOutSummary,
  orderOptOuts,
  pendingDeadline,
  remainingTime,
  shortDateLabel,
} from "./panelUtils.js";
import usePanelSelection, { useDetailFocus } from "./usePanelSelection.js";

const duration = (t, ms, mode) => {
  const { key, values } = durationLabel(ms, mode);
  return t(`adminWhatsApp.inbox.duration.${key}`, values);
};

/** Comment l'étudiant est parti, ou comment il est revenu (deuxième ligne de la liste). */
function summaryText(t, student, now) {
  const summary = optOutSummary(student);
  switch (summary.kind) {
    case "pending": {
      const left = (pendingDeadline(student) ?? now) - now;
      return left > 0 ? t("adminWhatsApp.panels.timeLeft", { time: duration(t, left, "since") }) : t("adminWhatsApp.panels.timeOver");
    }
    case "source": return t(`adminWhatsApp.consentSource.${summary.source}`);
    case "admin": return t("adminWhatsApp.panels.resubscribedBy", { name: `\u2068${summary.name}\u2069` });
    case "action": return t(`adminWhatsApp.consentAction.${summary.action}`);
    case "status": return t(`adminWhatsApp.consentStatus.${summary.status}`);
    default: return t("adminWhatsApp.panels.unknownOrigin");
  }
}

function OptOutRow({ student, selected, now, language, onOpen }) {
  const { t } = useTranslation();
  const time = shortDateLabel(student.changedAt, now, language);
  return (
    <li>
      <button
        type="button"
        className={`wai-conv${selected ? " wai-conv--selected" : ""}`}
        data-row-id={student._id}
        aria-current={selected ? "true" : undefined}
        title={formatWhatsAppPhone(student.phone)}
        onClick={() => onOpen(student._id)}
      >
        <StudentAvatar name={student.name} size="md" />
        <span className="wai-conv__body">
          <span className="wai-conv__row">
            <span className="wai-conv__name" dir="auto">{student.name || "—"}</span>
            <time className="wai-conv__time" dateTime={student.changedAt || undefined}>
              {time.kind === "yesterday" ? t("adminWhatsApp.inbox.yesterday") : time.text}
            </time>
          </span>
          <span className="wai-conv__row">
            <span className="wai-conv__preview"><span className="wai-conv__preview-text">{summaryText(t, student, now)}</span></span>
            <ConsentTag status={student.status} />
          </span>
        </span>
      </button>
    </li>
  );
}

/** Titre et explication du statut actuel. */
function leadTexts(t, student, now, language) {
  const lead = optOutLead(student);
  if (lead.key === "pending") {
    const left = (pendingDeadline(student) ?? now) - now;
    return {
      title: left > 0
        ? t("adminWhatsApp.panels.lead.pending", { time: duration(t, left) })
        : t("adminWhatsApp.panels.lead.pendingOver"),
      text: t("adminWhatsApp.pendingExplanation"),
    };
  }
  const title = lead.key === "status"
    ? t(`adminWhatsApp.consentStatus.${student.status}`)
    : t(`adminWhatsApp.panels.lead.${lead.key}`, { date: formatDayTime(lead.date, language) });
  const summary = optOutSummary(student);
  const effect = t(`adminWhatsApp.panels.effect.${student.status === "unsubscribed" ? "unsubscribed" : "subscribed"}`);
  let origin = "";
  if (summary.kind === "source") origin = t("adminWhatsApp.panels.origin", { source: t(`adminWhatsApp.consentSource.${summary.source}`) });
  else if (summary.kind === "unknown") origin = `${t("adminWhatsApp.panels.unknownOrigin")}.`;
  else if (summary.kind === "admin") origin = t("adminWhatsApp.panels.by", { name: `\u2068${summary.name}\u2069` });
  return { title, text: [origin, effect].filter(Boolean).join(" ") };
}

/**
 * Détail : statut actuel (compte à rebours si une demande attend), historique,
 * réabonnement à la demande de l'étudiant.
 * entry : ligne de la liste, null si l'étudiant n'y est pas (lien ancien).
 */
function OptOutDetail({ studentId, entry, now, language, onBack, onConsent }) {
  const { t } = useTranslation();
  const [consent, setConsent] = useState({ loaded: false, data: null, error: "", notFound: false });
  const [reloadToken, setReloadToken] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const titleRef = useRef(null);
  const version = `${entry?.status || ""}|${entry?.changedAt || ""}`;

  // Relu quand la ligne change (réponse de l'étudiant, délai de 24 h dépassé).
  useEffect(() => {
    let active = true;
    whatsappService.getStudentConsent(studentId)
      .then(({ data }) => {
        if (!active) return;
        setConsent({ loaded: true, data, error: "", notFound: false });
        onConsent(data);
      })
      .catch((error) => {
        if (!active) return;
        setConsent((current) => ({
          ...current,
          loaded: true,
          error: error?.response?.data?.message || t("adminWhatsApp.consentLoadError"),
          notFound: error?.response?.status === 404,
        }));
      });
    return () => { active = false; };
  }, [studentId, version, reloadToken, onConsent, t]);

  const student = entry || optOutFromConsent(consent.data);
  const history = consent.data?.history || [];
  const deadline = student ? pendingDeadline(student) : null;
  const lead = student ? leadTexts(t, student, now, language) : null;
  const conversationPhone = consent.data?.conversationPhone;

  const onResubscribed = (data) => {
    setConfirming(false);
    setConsent({ loaded: true, data, error: "", notFound: false });
    onConsent(data);
    // Le bouton « Réabonner » a disparu : le clavier passe au nouveau statut.
    setTimeout(() => titleRef.current?.focus({ preventScroll: true }), 0);
  };

  return (
    <section className="wai-thread wac-detail" aria-label={student?.name || t("adminWhatsApp.consentTitle")}>
      <header className="wai-thread__head">
        <button type="button" className="wai-icon-btn wai-thread__back" onClick={onBack} aria-label={t("adminWhatsApp.panels.backToOptOuts")}>
          <FiArrowLeft className="wai-rtl-flip" aria-hidden="true" />
        </button>
        {student && <StudentAvatar name={student.name} />}
        <div className="wai-thread__who">
          <h2 className="wai-thread__name">
            <span className="wai-thread__title" dir="auto">{student ? student.name || "—" : consent.loaded ? t("adminWhatsApp.consentTitle") : "…"}</span>
            {student && <ConsentTag status={student.status} />}
          </h2>
          {student && <p className="wai-thread__sub"><span dir="ltr">{formatWhatsAppPhone(student.phone)}</span></p>}
        </div>
        {conversationPhone && (
          <Link
            className="wai-icon-btn"
            to={conversationPath(conversationPhone)}
            title={t("adminWhatsApp.panels.openConversation")}
            aria-label={t("adminWhatsApp.panels.openConversation")}
          >
            <FiMessageCircle aria-hidden="true" />
          </Link>
        )}
        {deadline && (
          <span className="wai-thread__bar wai-thread__bar--soon" aria-hidden="true">
            <span style={{ width: `${remainingTime(deadline, now).ratio * 100}%` }} />
          </span>
        )}
      </header>

      <div className="wac-detail__scroll">
        <div className="wac-detail__body wau-body">
          {lead && (
            <div className="wau-lead">
              <h3 ref={titleRef} tabIndex={-1}>{lead.title}</h3>
              <p>{lead.text}</p>
            </div>
          )}
          {consent.notFound && !student ? (
            <p className="wai-list__empty" role="alert">{consent.error}</p>
          ) : (
            <>
              <h4 className="wau-sub">{t("adminWhatsApp.history")}</h4>
              <LoadError message={consent.error} onRetry={() => setReloadToken((value) => value + 1)} />
              {!consent.loaded && (
                <div className="wau-loading" aria-hidden="true">
                  <span className="wai-skeleton wai-skeleton-line" />
                  <span className="wai-skeleton wai-skeleton-line wai-skeleton-line--short" />
                  <span className="wai-skeleton wai-skeleton-line" />
                </div>
              )}
              {consent.data && <ConsentTimeline history={history} deadline={deadline} language={language} />}
            </>
          )}
        </div>
      </div>

      {student && student.status !== "subscribed" && (
        <div className="wai-closed wau-foot">
          <p>
            <FiInfo aria-hidden="true" />
            <span><strong>{t("adminWhatsApp.panels.resubscribeRule")}</strong> {t("adminWhatsApp.panels.resubscribeSelf")}</span>
          </p>
          <button type="button" className="wai-btn" onClick={() => setConfirming(true)}>
            <FiRefreshCw aria-hidden="true" />{t("adminWhatsApp.resubscribe")}
          </button>
        </div>
      )}

      {confirming && student && (
        <WhatsAppResubscribeDialog
          student={student}
          onClose={() => {
            setConfirming(false);
            // Refus possible parce que le statut vient de changer : on le relit.
            setReloadToken((value) => value + 1);
          }}
          onDone={onResubscribed}
        />
      )}
    </section>
  );
}

/**
 * Section « Désinscriptions » : étudiants désinscrits, en attente de
 * confirmation (en premier) ou revenus depuis ; historique à droite.
 */
export default function OptOutsPanel({ data, mobile, language }) {
  const { t } = useTranslation();
  const { optedOut, loaded, error, reload } = data;
  const now = useNow();
  const panelRef = useRef(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const { searchRef, listRef, onListKeyDown, onSearchKeyDown } = useListKeyboard({ rowSelector: ".wai-conv", search, onSearchChange: setSearch });
  const students = orderOptOuts(optedOut);
  const { urlId, selectedId, open, close } = usePanelSelection({ param: "student", items: students, mobile });
  useDetailFocus({ panelRef, mobile, openId: urlId });

  if (loaded && !students.length && !urlId) {
    return (
      <div className="wac">
        <LoadError message={error} onRetry={reload} />
        <div className="wac-blank">
          <div className="wai-list__head"><h2 className="wai-list__title">{t("adminWhatsApp.tabs.optouts")}</h2></div>
          <div className="wac-empty">
            <h3>{t("adminWhatsApp.panels.noOptOutTitle")}</h3>
            <p>{t("adminWhatsApp.panels.noOptOutText")}</p>
          </div>
        </div>
      </div>
    );
  }

  const counts = optOutFilterCounts(students);
  const shown = filterOptOuts(students, { filter, query: search });
  return (
    <div className="wac" ref={panelRef}>
      <div className="wai">
        <aside className="wai-list" aria-label={t("adminWhatsApp.panels.optOutList")} inert={mobile && Boolean(urlId)}>
          <div className="wai-list__head"><h2 className="wai-list__title">{t("adminWhatsApp.tabs.optouts")}</h2></div>
          <div className="wai-list__top">
            <SearchField
              inputRef={searchRef}
              value={search}
              onChange={setSearch}
              onKeyDown={onSearchKeyDown}
              placeholder={t("adminWhatsApp.inbox.searchPlaceholder")}
              label={t("adminWhatsApp.searchLabel")}
              shortcut
            />
            <FilterChips
              className="wau-chips"
              label={t("adminWhatsApp.filterByStatus")}
              value={filter}
              onChange={setFilter}
              options={OPT_OUT_FILTERS.map((key) => ({
                key,
                label: t(`adminWhatsApp.panels.optOutFilters.${key}`),
                count: key === "pending" ? counts.pending : 0,
              }))}
            />
          </div>
          <LoadError message={error} onRetry={reload} />
          <div className="wai-list__scroll" aria-busy={!loaded && !error}>
            {!loaded && !error && <RowsSkeleton />}
            {loaded && shown.length === 0 && (
              <p className="wai-list__empty">{t(`adminWhatsApp.panels.${search.trim() ? "noStudentMatch" : "noStudentInFilter"}`)}</p>
            )}
            {shown.length > 0 && (
              <ul className="wai-list__items" ref={listRef} onKeyDown={onListKeyDown}>
                {shown.map((student) => (
                  <OptOutRow
                    key={student._id}
                    student={student}
                    selected={String(student._id) === selectedId}
                    now={now}
                    language={language}
                    onOpen={open}
                  />
                ))}
              </ul>
            )}
          </div>
        </aside>
        {selectedId ? (
          <OptOutDetail
            key={selectedId}
            studentId={selectedId}
            entry={students.find((student) => String(student._id) === selectedId) || null}
            now={now}
            language={language}
            onBack={close}
            onConsent={data.syncStudent}
          />
        ) : <section className="wai-thread wai-thread--empty wac-detail" aria-hidden="true" />}
      </div>
    </div>
  );
}
