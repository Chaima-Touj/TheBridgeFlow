import {
  FiAlertCircle,
  FiCheck,
  FiClock,
  FiCornerUpLeft,
  FiExternalLink,
  FiFileText,
  FiPaperclip,
  FiPhone,
  FiRotateCw,
  FiZap,
} from "react-icons/fi";
import { useTranslation } from "react-i18next";
import {
  failureLabelKey,
  formatClock,
  isLocalMessage,
  splitLinks,
  tickState,
} from "./inboxUtils.js";

const SAFE_URL = /^https?:\/\//i;
const MEDIA_TYPES = ["image", "audio", "video", "document", "sticker", "location", "contacts", "reaction"];

/**
 * Coches d'un message envoyé : horloge (en cours d'envoi), 1 coche (envoyé),
 * 2 coches (délivré), 2 coches bleues (lu), icône rouge (échec, motif au survol).
 */
export function Ticks({ state, title = "", small = false }) {
  const { t } = useTranslation();
  if (!state) return null;
  const label = t(`adminWhatsApp.inbox.status.${state}`);
  const className = `wai-ticks wai-ticks--${state}${small ? " wai-ticks--small" : ""}`;
  if (state === "failed") {
    return (
      <span className={className} title={title || label} role="img" aria-label={label}>
        <FiAlertCircle aria-hidden="true" />
      </span>
    );
  }
  if (state === "sending") {
    return (
      <span className={className} title={label} role="img" aria-label={label}>
        <FiClock aria-hidden="true" />
      </span>
    );
  }
  const double = state === "delivered" || state === "read";
  return (
    <span className={`${className}${double ? " wai-ticks--double" : ""}`} title={label} role="img" aria-label={label}>
      <FiCheck aria-hidden="true" />
      {double && <FiCheck aria-hidden="true" />}
    </span>
  );
}

/** Texte du message : retours à la ligne gardés, liens http(s) cliquables. */
function MessageText({ text }) {
  if (!text) return null;
  // Découpage figé d'un texte qui ne change pas : l'index suffit comme clé.
  return splitLinks(text).map((part, index) => (part.type === "link"
    ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">{part.value}</a>
    : <span key={index}>{part.value}</span>));
}

/**
 * Heure + coches en bas à droite de la bulle, sur la dernière ligne du texte
 * quand il reste de la place : une copie invisible réserve la place à la fin
 * du texte, l'originale est posée par-dessus.
 */
function MessageMeta({ message, out, tick, failureTitle, language }) {
  const clock = formatClock(message.at, language);
  return (
    <>
      <span className="wai-meta wai-meta--ghost" aria-hidden="true">
        <span>{clock}</span>
        {out && tick && <span className="wai-ticks wai-ticks--ghost" />}
      </span>
      <span className="wai-meta">
        <time dateTime={message.at || undefined}>{clock}</time>
        {out && <Ticks state={tick} title={tick === "failed" ? failureTitle : ""} />}
      </span>
    </>
  );
}

function ButtonRows({ message }) {
  const templateButtons = Array.isArray(message.template?.buttons) ? message.template.buttons : [];
  const autoButtons = Array.isArray(message.buttons) ? message.buttons : [];
  if (!templateButtons.length && !autoButtons.length) return null;
  return (
    <div className="wai-bubble__buttons">
      {templateButtons.map((button, index) => {
        const type = String(button.type || "").toLowerCase();
        const key = `${type}:${button.text}:${index}`;
        if (type === "url" && SAFE_URL.test(button.url || "")) {
          return (
            <a key={key} href={button.url} target="_blank" rel="noopener noreferrer">
              <FiExternalLink aria-hidden="true" />{button.text}
            </a>
          );
        }
        if (type === "url") return <span key={key}><FiExternalLink aria-hidden="true" />{button.text}</span>;
        if (type === "phone_number") return <span key={key}><FiPhone aria-hidden="true" />{button.text}</span>;
        return <span key={key}><FiCornerUpLeft className="wai-rtl-flip" aria-hidden="true" />{button.text}</span>;
      })}
      {autoButtons.map((button, index) => (
        <span key={`auto:${button.title}:${index}`}>{button.title}</span>
      ))}
    </div>
  );
}

/** Motif d'échec : bulle locale (pas de réponse du serveur…) ou statut enregistré par le serveur. */
function useFailure(message) {
  const { t } = useTranslation();
  if (message.localError) {
    const text = t(`adminWhatsApp.inbox.localErrors.${message.localError.code}`, {
      defaultValue: t("adminWhatsApp.inbox.localErrors.SERVER"),
    });
    return { prefix: t("adminWhatsApp.inbox.failure.notSent"), text, title: text, retry: Boolean(message.localError.retry) };
  }
  const labelKey = failureLabelKey(message.errorCode);
  // Libellé propre à la messagerie (sans nom de marque) quand il existe.
  const reason = t(`adminWhatsApp.inbox.errors.${labelKey}`, { defaultValue: t(`adminWhatsApp.errors.${labelKey}`) });
  const code = message.errorCode ? ` (${message.errorCode})` : "";
  const detail = message.errorMessage ? ` — ${message.errorMessage}` : "";
  return {
    prefix: message.uncertain ? t("adminWhatsApp.inbox.failure.uncertain") : t("adminWhatsApp.inbox.failure.notSent"),
    text: `${reason}${code}`,
    title: `${reason}${code}${detail}`,
    retry: false,
  };
}

/**
 * Bulle : reçue au début de la ligne, envoyée à la fin. first = premier
 * message d'un groupe (queue de bulle, nom de l'auteur), last = dernier.
 * Actualités, modèles et réponses automatiques sont des cartes avec leurs boutons.
 */
export default function MessageBubble({ message, language, onRetry, first = true, last = true, animate = false }) {
  const { t } = useTranslation();
  const out = message.direction === "out";
  const tick = tickState(message);
  const failed = tick === "failed";
  const failure = useFailure(message);
  const kind = message.kind || "text";
  const card = out && (kind === "news" || kind === "template" || kind === "auto");
  const mediaType = MEDIA_TYPES.includes(message.mediaType) ? message.mediaType : "file";
  const showConsentTag = !out && kind !== "button" && message.consentReply;
  const classes = [
    "wai-msg",
    `wai-msg--${out ? "out" : "in"}`,
    first && "wai-msg--first",
    last && "wai-msg--last",
    animate && "wai-msg--new",
    failed && "wai-msg--failed",
    tick === "sending" && "wai-msg--sending",
  ].filter(Boolean).join(" ");

  return (
    <div className={classes}>
      <div className={`wai-bubble${card ? " wai-bubble--card" : ""}`}>
        {out && kind === "news" && (
          <div className="wai-bubble__label"><FiFileText aria-hidden="true" />{t("adminWhatsApp.inbox.kind.news")}</div>
        )}
        {out && kind === "template" && (
          <div className="wai-bubble__label">
            <FiFileText aria-hidden="true" />
            {t("adminWhatsApp.inbox.kind.template", { name: message.template?.name || "" })}
          </div>
        )}
        {out && kind === "auto" && (
          <div className="wai-bubble__label"><FiZap aria-hidden="true" />{t("adminWhatsApp.inbox.kind.auto")}</div>
        )}
        {out && first && (kind === "text" || kind === "template") && message.sentBy?.name && (
          <div className="wai-bubble__by" dir="auto">{message.sentBy.name}</div>
        )}
        {!out && kind === "button" && (
          <div className="wai-bubble__quote"><FiCornerUpLeft className="wai-rtl-flip" aria-hidden="true" />{t("adminWhatsApp.inbox.kind.button")}</div>
        )}
        {showConsentTag && (
          <div className="wai-bubble__chip">
            {t(`adminWhatsApp.consentReply.${message.consentReply}`, { defaultValue: message.consentReply })}
            {" · "}
            {t("adminWhatsApp.inbox.kind.handledAutomatically")}
          </div>
        )}
        <div className="wai-bubble__body" dir="auto">
          {kind === "media" && (
            <span className="wai-bubble__media">
              <FiPaperclip aria-hidden="true" />
              {t("adminWhatsApp.inbox.media", { type: t(`adminWhatsApp.inbox.mediaTypes.${mediaType}`) })}
            </span>
          )}
          {kind === "media" && message.text && <br />}
          <MessageText text={message.text} />
          <MessageMeta message={message} out={out} tick={tick} failureTitle={failure.title} language={language} />
        </div>
        {failed && (
          <div className="wai-bubble__fail">
            <FiAlertCircle aria-hidden="true" />
            <span><strong>{failure.prefix}</strong> · {failure.text}</span>
            {failure.retry && isLocalMessage(message) && (
              <button type="button" className="wai-link-btn" onClick={() => onRetry?.(message)}>
                <FiRotateCw aria-hidden="true" /> {t("adminWhatsApp.inbox.retrySend")}
              </button>
            )}
          </div>
        )}
        <ButtonRows message={message} />
      </div>
    </div>
  );
}
