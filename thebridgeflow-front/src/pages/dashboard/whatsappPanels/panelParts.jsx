import { useEffect, useRef } from "react";
import {
  FiAlertCircle,
  FiAlertTriangle,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiPauseCircle,
  FiRefreshCw,
  FiSlash,
  FiUsers,
} from "react-icons/fi";
import { Trans, useTranslation } from "react-i18next";
import { formatWhatsAppPhone, whatsappConsentSourceKey, whatsappErrorLabelKey } from "../../../utils/whatsappDisplay.js";
import { ConversationAvatar } from "../whatsappInbox/ConversationList.jsx";
import { formatClock } from "../whatsappInbox/inboxUtils.js";
import { formatDay, formatDayTime, sendingState } from "./panelUtils.js";

/** Avatar d'un étudiant (mêmes teintes que dans les conversations). */
export function StudentAvatar({ name, size = "sm" }) {
  return <ConversationAvatar conversation={{ student: { name } }} size={size} />;
}

const MARK_ICONS = { recipients: FiUsers, pending: FiClock, failed: FiAlertCircle, skipped: FiSlash };

/** Icône d'un statut : les coches des messages, ou une icône pour les autres cas. Le texte est toujours à côté. */
export function StatusMark({ status }) {
  const Icon = MARK_ICONS[status];
  if (Icon) return <span className={`wac-mark wac-mark--${status}`} aria-hidden="true"><Icon /></span>;
  const double = status !== "sent";
  return (
    <span className={`wac-mark wai-ticks wai-ticks--${status}${double ? " wai-ticks--double" : ""}`} aria-hidden="true">
      <FiCheck />
      {double && <FiCheck />}
    </span>
  );
}

export function ConsentTag({ status, label = "" }) {
  const { t } = useTranslation();
  if (!status) return null;
  return <span className={`wai-tag wai-tag--${status}`}>{label || t(`adminWhatsApp.inbox.tags.${status}`)}</span>;
}

/** Filtres en pastilles ; celle qui est active reste visible quand la rangée défile. */
export function FilterChips({ options, value, onChange, label, className = "" }) {
  const rowRef = useRef(null);
  useEffect(() => {
    const row = rowRef.current;
    const active = row?.querySelector(".wai-chip--active");
    if (!active) return;
    const chip = active.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    if (chip.left < box.left) row.scrollLeft -= box.left - chip.left + 40;
    else if (chip.right > box.right) row.scrollLeft += chip.right - box.right + 40;
  }, [value]);
  return (
    <div className={`wai-chips ${className}`} role="group" aria-label={label} ref={rowRef}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          className={`wai-chip${option.key === value ? " wai-chip--active" : ""}`}
          aria-pressed={option.key === value}
          onClick={() => onChange(option.key)}
        >
          {option.label}
          {option.count > 0 && <span className="wai-chip__count">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Erreur de chargement, avec « Réessayer ». */
export function LoadError({ message, onRetry }) {
  const { t } = useTranslation();
  if (!message) return null;
  return (
    <div className="wai-list__error" role="alert">
      <span>{message}</span>
      <button type="button" className="wai-link-btn" onClick={onRetry}>
        <FiRefreshCw aria-hidden="true" /> {t("adminWhatsApp.inbox.retry")}
      </button>
    </div>
  );
}

/** Lignes qui brillent pendant le premier chargement. */
export function RowsSkeleton({ count = 6, avatar = true }) {
  return (
    <ul className="wai-list__items" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <li key={index} className="wai-conv wai-conv--skeleton">
          {avatar && <span className="wai-avatar wai-avatar--md wai-skeleton" />}
          <span className="wai-conv__body">
            <span className="wai-skeleton wai-skeleton-line" />
            <span className="wai-skeleton wai-skeleton-line wai-skeleton-line--short" />
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Bandeau affiché quand l'envoi demande une action : désactivé sur le serveur,
 * suspendu après une erreur Meta, ou débit limité par Meta.
 */
export function SendingBand({ sending, language, resuming, resumeError, onResume }) {
  const { t } = useTranslation();
  if (!sending) return null;
  const state = sendingState(sending);
  if (!["off", "paused", "slow"].includes(state)) return null;
  const { paused } = sending;
  const text = {
    off: { title: t("adminWhatsApp.panels.offTitle"), help: t("adminWhatsApp.panels.offHelp") },
    paused: {
      title: t("adminWhatsApp.pausedSince", { date: formatDayTime(paused?.pausedAt, language) }),
      help: `${t(`adminWhatsApp.errors.${whatsappErrorLabelKey(paused?.errorCode) || "unknown"}`)}. ${t("adminWhatsApp.panels.pausedHelp")}`,
      action: t("adminWhatsApp.resume"),
    },
    slow: {
      title: t("adminWhatsApp.panels.slowTitle", { time: formatClock(sending.throttledUntil, language) }),
      help: t("adminWhatsApp.panels.slowHelp"),
      action: t("adminWhatsApp.resumeNow"),
    },
  }[state];
  return (
    <div className={`wac-band wac-band--${state === "paused" ? "red" : "amber"}`} role={state === "paused" ? "alert" : "status"}>
      <FiAlertTriangle aria-hidden="true" />
      <div className="wac-band__text">
        <strong>{text.title}</strong>
        <p>{text.help}</p>
        {state === "paused" && (
          <details>
            <summary>{t("adminWhatsApp.panels.technicalDetails")}</summary>
            <p>
              {t("adminWhatsApp.pausedReason", { code: paused.errorCode || "—", message: paused.message || t("adminWhatsApp.pausedNoMessage") })}
              {paused.fbtraceId && <bdi>{` (fbtrace_id : ${paused.fbtraceId})`}</bdi>}
            </p>
          </details>
        )}
        {resumeError && text.action && <p className="wac-band__error" role="alert">{resumeError}</p>}
      </div>
      {text.action && (
        <button type="button" className="wai-btn wac-band__btn" onClick={onResume} disabled={resuming}>
          {resuming ? t("adminWhatsApp.resuming") : text.action}
        </button>
      )}
    </div>
  );
}

const QUOTA_STATES = {
  on: { Icon: FiCheckCircle, tone: "good" },
  full: { Icon: FiClock, tone: "warn" },
  slow: { Icon: FiClock, tone: "warn" },
  off: { Icon: FiSlash, tone: "warn" },
  paused: { Icon: FiPauseCircle, tone: "bad" },
};

/** État de l'envoi : étudiants contactés sur 24 h, places libres, messages en attente. */
export function SendingQuota({ sending, language }) {
  const { t } = useTranslation();
  if (!sending) return null;
  const state = sendingState(sending);
  const { Icon, tone } = QUOTA_STATES[state];
  const used = Number(sending.used) || 0;
  const limit = Number(sending.dailyLimit) || 250;
  const pending = Number(sending.pending) || 0;
  const remaining = Number(sending.remaining) || 0;
  const waiting = t("adminWhatsApp.panels.quota.waiting", { count: pending });
  let detail = `${t("adminWhatsApp.panels.quota.free", { count: remaining })} · ${waiting}`;
  if (state === "off" || state === "paused") detail = waiting;
  else if (remaining === 0) {
    detail = sending.nextSlotAt
      ? `${t("adminWhatsApp.panels.quota.nextSlot", { time: formatClock(sending.nextSlotAt, language) })} · ${waiting}`
      : waiting;
  }
  return (
    <section className="wac-quota" aria-label={t("adminWhatsApp.sendingTitle")}>
      <p className="wac-quota__row">
        <span className={`wac-quota__state wac-quota__state--${tone}`}><Icon aria-hidden="true" />{t(`adminWhatsApp.panels.quota.${state}`)}</span>
        <span className="wac-quota__num">
          <Trans
            t={t}
            i18nKey="adminWhatsApp.panels.quota.used"
            values={{ used, limit }}
            components={{ b: <b />, unit: <span className="wac-quota__unit" /> }}
          />
        </span>
      </p>
      <div
        className={`wac-meter${remaining === 0 ? " wac-meter--full" : ""}`}
        role="meter"
        aria-label={t("adminWhatsApp.sendingTitle")}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
      >
        <span style={{ inlineSize: `${Math.min(100, (used / limit) * 100)}%` }} />
      </div>
      <p className="wac-quota__sub">{detail}</p>
    </section>
  );
}

function TimelineStep({ kind, at, title, detail, language }) {
  return (
    <li className={`wau-step wau-step--${kind}`}>
      <time dateTime={new Date(at).toISOString()}>
        <span>{formatDay(at, language)}</span>
        <span>{formatClock(at, language)}</span>
      </time>
      <div>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
    </li>
  );
}

/** Historique du consentement, du plus récent au plus ancien. deadline : étape à venir si une demande attend. */
export function ConsentTimeline({ history, deadline = null, language }) {
  const { t } = useTranslation();
  if (!history.length && !deadline) return <p className="wau-none">{t("adminWhatsApp.noHistory")}</p>;
  return (
    <ol className="wau-timeline">
      {deadline && (
        <TimelineStep
          kind="next"
          at={deadline}
          title={t("adminWhatsApp.panels.autoOptOut")}
          detail={t("adminWhatsApp.panels.autoOptOutWhy")}
          language={language}
        />
      )}
      {history.map((event) => (
        <TimelineStep
          key={event._id}
          kind={event.action}
          at={event.createdAt}
          title={t(`adminWhatsApp.consentAction.${event.action}`, { defaultValue: event.action })}
          detail={(
            <>
              {t(`adminWhatsApp.consentSource.${whatsappConsentSourceKey(event.source)}`)}
              {event.adminName && <> · <bdi>{event.adminName}</bdi></>}
            </>
          )}
          language={language}
        />
      ))}
    </ol>
  );
}

/** Étudiant en tête d'une fenêtre : avatar, nom, numéro, statut. */
export function StudentSummary({ name, phone, status }) {
  return (
    <div className="wac-who">
      <StudentAvatar name={name} />
      <div>
        <strong dir="auto">{name || "—"}</strong>
        {phone && <span dir="ltr">{formatWhatsAppPhone(phone)}</span>}
      </div>
      <ConsentTag status={status} />
    </div>
  );
}
