import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import {
  FiAlertTriangle,
  FiArrowLeft,
  FiChevronDown,
  FiClock,
  FiCopy,
  FiFileText,
  FiLink,
  FiLock,
  FiMoreVertical,
  FiRefreshCw,
  FiUser,
  FiUserPlus,
  FiX,
  FiXCircle,
} from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext.jsx";
import { whatsappService } from "../../../services/whatsapp.service.js";
import { startVisiblePolling } from "../../../utils/visiblePolling.js";
import { formatWhatsAppPhone } from "../../../utils/whatsappDisplay.js";
import { WhatsAppResubscribeDialog } from "../WhatsAppStudentConsent.jsx";
import { ConversationAvatar } from "./ConversationList.jsx";
import LinkStudentDialog, { UnlinkDialog } from "./LinkStudentDialog.jsx";
import MessageBubble from "./MessageBubble.jsx";
import MessageComposer from "./MessageComposer.jsx";
import TemplateDialog from "./TemplateDialog.jsx";
import {
  dayKind,
  durationLabel,
  formatDayDate,
  groupMessagesByDay,
  isLocalMessage,
  latestMessageTime,
  mergeMessages,
  newClientId,
  sendFailure,
  sinceFrom,
  windowInfo,
  windowProgress,
  withGroupFlags,
} from "./inboxUtils.js";

const THREAD_POLL_MS = 10_000;
const PAGE_SIZE = 50;
const NEAR_BOTTOM_PX = 120;
// Bouton « aller en bas » dès que l'admin est remonté d'un écran environ.
const AWAY_FROM_BOTTOM_PX = 320;
const COPIED_MS = 2500;
const MOBILE_QUERY = "(max-width: 900px)";

const nearBottom = (element) => !element || element.scrollHeight - element.scrollTop - element.clientHeight < NEAR_BOTTOM_PX;
const oldestServerAt = (messages) => messages.find((message) => !isLocalMessage(message))?.at || null;
const mergeConversation = (current, next) => (next ? { ...(current || {}), ...next } : current);

/** Texte de la fenêtre : « Fenêtre ouverte · 23 h 41 min » ou « Fenêtre fermée depuis 1 j ». */
function windowText(t, info, forcedClosed) {
  if (info.open && !forcedClosed) {
    const duration = durationLabel(info.remainingMs);
    return `${t("adminWhatsApp.inbox.window.open")} · ${t(`adminWhatsApp.inbox.duration.${duration.key}`, duration.values)}`;
  }
  if (info.neverOpened || forcedClosed) return t("adminWhatsApp.inbox.window.closed");
  const since = durationLabel(info.closedForMs, "since");
  return t("adminWhatsApp.inbox.window.closedSince", { time: t(`adminWhatsApp.inbox.duration.${since.key}`, since.values) });
}

/** Pastille de la fenêtre de 24 h (verte, orange sous 1 h, grise une fois fermée). */
function WindowPill({ info, forcedClosed }) {
  const { t } = useTranslation();
  const open = info.open && !forcedClosed;
  const modifier = open ? (info.closingSoon ? " wai-window--soon" : "") : " wai-window--closed";
  return (
    <span className={`wai-window${modifier}`} title={t(`adminWhatsApp.inbox.window.${open ? "openHelp" : "closedHelp"}`)}>
      {open ? <FiClock aria-hidden="true" /> : <FiLock aria-hidden="true" />}
      {windowText(t, info, forcedClosed)}
    </span>
  );
}

/** Statut à côté du nom : abonné, en attente, désinscrit, arrêt demandé (inconnu) ou non lié. */
function StatusTag({ conversation }) {
  const { t } = useTranslation();
  const student = conversation?.student;
  if (!conversation) return null;
  if (!student) {
    return conversation.optedOut
      ? <span className="wai-tag wai-tag--unsubscribed">{t("adminWhatsApp.inbox.optedOutBadge")}</span>
      : <span className="wai-tag wai-tag--unknown">{t("adminWhatsApp.inbox.tags.unknown")}</span>;
  }
  const status = ["subscribed", "pending", "unsubscribed"].includes(student.consentStatus) ? student.consentStatus : "subscribed";
  return <span className={`wai-tag wai-tag--${status}`}>{t(`adminWhatsApp.inbox.tags.${status}`)}</span>;
}

/**
 * Menu « ⋯ » du fil : flèches haut / bas, Début / Fin, Échap (le focus revient
 * au bouton), Tab ou clic à côté pour fermer. items : { key, icon, label,
 * hint, to, onSelect, disabled, mobileOnly }.
 */
function ThreadMenu({ items }) {
  const { t } = useTranslation();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    // Première entrée visible : certaines n'existent que sur mobile (display: none
    // sur ordinateur) et ne peuvent pas recevoir le focus.
    Array.from(menuRef.current?.querySelectorAll("[role='menuitem']") || [])
      .find((element) => element.offsetParent !== null)?.focus();
    const onPointerDown = (event) => {
      if (menuRef.current?.contains(event.target) || buttonRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const close = (restoreFocus) => {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    const entries = Array.from(menuRef.current?.querySelectorAll("[role='menuitem']") || [])
      .filter((element) => element.offsetParent !== null);
    const index = entries.indexOf(document.activeElement);
    let next = null;
    if (event.key === "ArrowDown") next = index + 1;
    else if (event.key === "ArrowUp") next = index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = entries.length - 1;
    if (next === null || !entries.length) return;
    event.preventDefault();
    entries[(next + entries.length) % entries.length].focus();
  };

  const choose = (item) => {
    if (item.disabled) return;
    close(!item.to);
    item.onSelect?.();
  };

  return (
    <div className="wai-more">
      <button
        ref={buttonRef}
        type="button"
        className="wai-icon-btn"
        onClick={() => setOpen((value) => !value)}
        aria-label={t("adminWhatsApp.inbox.menu")}
        title={t("adminWhatsApp.inbox.menu")}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
      >
        <FiMoreVertical aria-hidden="true" />
      </button>
      {open && (
        <div className="wai-menu" id={menuId} role="menu" aria-label={t("adminWhatsApp.inbox.menu")} ref={menuRef} onKeyDown={onKeyDown}>
          {items.map((item) => {
            const Icon = item.icon;
            const className = `wai-menu__item${item.mobileOnly ? " wai-menu__item--mobile" : ""}${item.separated ? " wai-menu__item--separated" : ""}`;
            const content = (
              <>
                <Icon aria-hidden="true" />
                <span>
                  {item.label}
                  {item.disabled && item.hint && <small>{item.hint}</small>}
                </span>
              </>
            );
            return item.to ? (
              <Link key={item.key} to={item.to} role="menuitem" tabIndex={-1} className={className} onClick={() => choose(item)}>
                {content}
              </Link>
            ) : (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={className}
                aria-disabled={item.disabled || undefined}
                onClick={() => choose(item)}
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function templateBlockedText(t, conversation) {
  if (conversation?.optedOut) return t("adminWhatsApp.inbox.blocked.optedOut");
  if (conversation?.student?.consentStatus === "unsubscribed") return t("adminWhatsApp.inbox.blocked.unsubscribed");
  if (conversation?.student?.consentStatus === "pending") return t("adminWhatsApp.inbox.blocked.pending");
  // Codes renvoyés par le serveur (templateBlockedReason).
  const byCode = { opted_out: "optedOut", unsubscribed: "unsubscribed", pending: "pending" };
  return t(`adminWhatsApp.inbox.blocked.${byCode[conversation?.templateBlockedReason] || "generic"}`);
}

function consentWarningKey(conversation) {
  if (conversation?.student?.consentStatus === "unsubscribed") return "unsubscribed";
  if (conversation?.student?.consentStatus === "pending") return "pending";
  if (!conversation?.student && conversation?.optedOut) return "optedOut";
  return "";
}

export default function ConversationThread({ phone, initialConversation, now, language, onBack, onConversationChange, onActivity }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const reasonId = useId();
  const [thread, setThread] = useState(() => ({
    status: "loading",
    conversation: initialConversation || null,
    messages: [],
    hasMore: false,
    error: "",
  }));
  const [reloadToken, setReloadToken] = useState(0);
  const [older, setOlder] = useState({ loading: false, error: "" });
  const [banner, setBanner] = useState("");
  // Messages arrivés pendant que l'admin lisait plus haut, et position du défilement.
  const [newCount, setNewCount] = useState(0);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const [copied, setCopied] = useState("");
  // Seuls les messages postérieurs à l'ouverture du fil apparaissent en fondu
  // (pas le chargement initial ni les pages plus anciennes).
  const [openedAt] = useState(() => Date.now());
  // Meta a refusé un message (131047) ou le serveur a répondu WINDOW_CLOSED :
  // fermé jusqu'au prochain message reçu (lastIncomingAt différent).
  const [forcedClosedFor, setForcedClosedFor] = useState(null);
  const [dialog, setDialog] = useState("");
  const scrollRef = useRef(null);
  const stickToBottomRef = useRef(true);
  const scrollAnchorRef = useRef(null);
  const ownClientIdsRef = useRef(new Set());
  // Messages déjà affichés (page récente, pages plus anciennes, polling) : un
  // changement de statut d'un ancien message n'est jamais pris pour un nouveau.
  const seenIdsRef = useRef(new Set());

  const notifyConversation = useEffectEvent((conversation) => {
    if (conversation) onConversationChange?.(conversation);
  });
  const notifyActivity = useEffectEvent(() => onActivity?.());

  // Chargement du fil, puis toutes les 10 s les messages créés ou modifiés
  // depuis le dernier serverTime (− 5 s). Marque lu à l'ouverture et à
  // chaque nouveau message reçu pendant que le fil est affiché.
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let since = null;
    let stopPolling = null;
    let readPending = false;
    const seenIds = seenIdsRef.current;
    const controller = new AbortController();

    const markRead = () => {
      if (document.hidden) {
        readPending = true;
        return;
      }
      readPending = false;
      whatsappService.markConversationRead(phone)
        .then(({ data }) => {
          if (!active || !data?.conversation) return;
          setThread((current) => ({ ...current, conversation: mergeConversation(current.conversation, data.conversation) }));
          notifyConversation(data.conversation);
          notifyActivity();
        })
        .catch(() => {});
    };

    // Nouveaux messages (reçus, ou envoyés par un autre admin / automatiquement).
    const remember = (messages) => {
      let incoming = 0;
      let other = 0;
      for (const message of messages) {
        if (!message?.id || seenIds.has(message.id)) continue;
        seenIds.add(message.id);
        if (message.direction === "in") incoming += 1;
        else if (!message.clientId || !ownClientIdsRef.current.has(message.clientId)) other += 1;
      }
      return { incoming, other, count: incoming + other };
    };

    const poll = () => {
      if (inFlight || !since) return;
      inFlight = true;
      whatsappService.getConversationMessages(phone, { since }, { signal: controller.signal })
        .then(({ data }) => {
          if (!active) return;
          since = sinceFrom(data?.serverTime) || since;
          const messages = Array.isArray(data?.messages) ? data.messages : [];
          const fresh = remember(messages);
          if (fresh.count) {
            if (nearBottom(scrollRef.current)) stickToBottomRef.current = true;
            else setNewCount((value) => value + fresh.count);
          }
          setThread((current) => ({
            ...current,
            conversation: mergeConversation(current.conversation, data?.conversation),
            messages: mergeMessages(current.messages, messages, { floorAt: current.hasMore ? oldestServerAt(current.messages) : null }),
          }));
          if (data?.conversation) notifyConversation(data.conversation);
          if (fresh.incoming || readPending) markRead();
        })
        .catch(() => {})
        .finally(() => { inFlight = false; });
    };

    whatsappService.getConversationMessages(phone, { limit: PAGE_SIZE }, { signal: controller.signal })
      .then(({ data }) => {
        if (!active) return;
        const messages = Array.isArray(data?.messages) ? data.messages : [];
        remember(messages);
        since = sinceFrom(data?.serverTime) || sinceFrom(latestMessageTime(messages, data?.conversation?.lastMessageAt));
        stickToBottomRef.current = true;
        setThread((current) => ({
          status: "ready",
          conversation: mergeConversation(current.conversation, data?.conversation),
          messages: mergeMessages(current.messages, messages),
          hasMore: Boolean(data?.hasMore),
          error: "",
        }));
        if (data?.conversation) notifyConversation(data.conversation);
        if (data?.conversation?.lastIncomingAt) markRead();
        stopPolling = startVisiblePolling(poll, THREAD_POLL_MS);
      })
      .catch((error) => {
        if (!active || controller.signal.aborted) return;
        setThread((current) => ({ ...current, status: "error", error: error?.response?.status === 404 ? "notFound" : "load" }));
      });

    return () => {
      active = false;
      controller.abort();
      stopPolling?.();
    };
  }, [phone, reloadToken]);

  // Mobile : le fil est en plein écran, la page derrière ne défile pas.
  useEffect(() => {
    if (!window.matchMedia?.(MOBILE_QUERY).matches) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);

  // Défilement : en bas à l'ouverture, après un envoi et à l'arrivée d'un
  // message si l'admin était déjà en bas ; position gardée en chargeant
  // les messages précédents.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (scrollAnchorRef.current !== null) {
      element.scrollTop = element.scrollHeight - scrollAnchorRef.current;
      scrollAnchorRef.current = null;
    } else if (stickToBottomRef.current) {
      element.scrollTop = element.scrollHeight;
      stickToBottomRef.current = false;
    }
  }, [thread.messages, thread.status]);

  // Message éphémère « Numéro copié » : effacé après quelques secondes.
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(""), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const conversation = thread.conversation;
  const student = conversation?.student || null;
  const info = windowInfo(conversation, now);
  const forcedClosed = forcedClosedFor !== null && forcedClosedFor === (conversation?.lastIncomingAt || "");
  const windowOpen = info.open && !forcedClosed;
  const canSendTemplate = conversation?.canSendTemplate !== false;
  const warningKey = consentWarningKey(conversation);
  const canLink = Boolean(conversation) && !conversation.linked && (!student || Number(conversation.otherStudents) > 0);

  const applyConversation = (next) => {
    if (!next) return;
    setThread((current) => ({ ...current, conversation: mergeConversation(current.conversation, next) }));
    onConversationChange?.(next);
  };

  const refreshConversation = () => {
    whatsappService.getConversation(phone)
      .then(({ data }) => applyConversation(data?.conversation))
      .catch(() => {});
  };

  const closeWindowLocally = (lastIncomingAt) => {
    setForcedClosedFor(lastIncomingAt);
    refreshConversation();
  };

  // Envoi optimiste : bulle locale « en cours d'envoi », remplacée par le
  // message du serveur (même clientId). Erreur réseau : « Réessayer » avec le
  // même clientId (le serveur ne renvoie jamais deux fois).
  const send = (text, retryClientId = null) => {
    const clientId = retryClientId || newClientId();
    ownClientIdsRef.current.add(clientId);
    const lastIncomingAt = conversation?.lastIncomingAt || "";
    const local = {
      id: `local:${clientId}`,
      clientId,
      direction: "out",
      kind: "text",
      text,
      status: "sending",
      at: new Date().toISOString(),
      sentBy: user ? { _id: user._id, name: user.name } : null,
      localError: null,
    };
    stickToBottomRef.current = true;
    setBanner("");
    setThread((current) => ({ ...current, messages: mergeMessages(current.messages, [local]) }));
    whatsappService.sendConversationMessage(phone, { text, clientId })
      .then(({ data }) => {
        if (data?.message) {
          const message = { ...data.message, clientId: data.message.clientId || clientId };
          setThread((current) => ({ ...current, messages: mergeMessages(current.messages, [message]) }));
        }
        if (data?.windowClosed) closeWindowLocally(lastIncomingAt);
        onActivity?.();
      })
      .catch((error) => {
        const failure = sendFailure(error);
        setThread((current) => ({
          ...current,
          messages: mergeMessages(current.messages, [{ ...local, status: "failed", localError: failure }]),
        }));
        if (failure.windowClosed) closeWindowLocally(lastIncomingAt);
        if (failure.disabled) setBanner("sendingDisabled");
      });
  };

  const retry = (message) => {
    if (!message?.clientId || !message.text) return;
    send(message.text, message.clientId);
  };

  const loadOlder = () => {
    const before = oldestServerAt(thread.messages);
    if (!before || older.loading) return;
    setOlder({ loading: true, error: "" });
    whatsappService.getConversationMessages(phone, { before, limit: PAGE_SIZE })
      .then(({ data }) => {
        const element = scrollRef.current;
        scrollAnchorRef.current = element ? element.scrollHeight - element.scrollTop : null;
        const page = Array.isArray(data?.messages) ? data.messages : [];
        for (const message of page) if (message?.id) seenIdsRef.current.add(message.id);
        setThread((current) => ({
          ...current,
          messages: mergeMessages(current.messages, page),
          hasMore: Boolean(data?.hasMore),
        }));
        setOlder({ loading: false, error: "" });
      })
      .catch(() => setOlder({ loading: false, error: t("adminWhatsApp.inbox.loadOlderError") }));
  };

  const scrollToBottom = () => {
    const element = scrollRef.current;
    const smooth = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    element?.scrollTo({ top: element.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setNewCount(0);
  };

  const onScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    setAwayFromBottom(distance > AWAY_FROM_BOTTOM_PX);
    if (newCount && distance < NEAR_BOTTOM_PX) setNewCount(0);
  };

  const copyPhone = () => {
    const value = formatWhatsAppPhone(phone);
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(value))
      .then(() => setCopied("copied"), () => setCopied("copyError"));
  };

  const onResubscribed = () => {
    setDialog("");
    refreshConversation();
    onActivity?.();
  };

  const onTemplateSent = (message) => {
    setDialog("");
    if (message) {
      ownClientIdsRef.current.add(message.clientId);
      stickToBottomRef.current = true;
      setThread((current) => ({ ...current, messages: mergeMessages(current.messages, [message]) }));
    }
    onActivity?.();
  };

  const onLinkChanged = (next) => {
    setDialog("");
    if (next) applyConversation(next);
    else refreshConversation();
    onActivity?.();
  };

  const retryLoad = () => {
    setThread((current) => ({ ...current, status: "loading", error: "" }));
    setReloadToken((value) => value + 1);
  };

  const name = student?.name || "";
  const items = withGroupFlags(groupMessagesByDay(thread.messages));
  const profilePath = student?._id ? `/dashboard/admin/users/${encodeURIComponent(student._id)}` : "";
  const canResubscribe = Boolean(student?._id) && ["pending", "unsubscribed"].includes(student.consentStatus);
  const progress = windowOpen ? windowProgress(info) : 0;
  const menuItems = [
    profilePath && { key: "profile", icon: FiUser, label: t("adminWhatsApp.inbox.studentProfile"), to: profilePath, mobileOnly: true },
    canLink && !student && { key: "link", icon: FiUserPlus, label: t("adminWhatsApp.inbox.link.button"), onSelect: () => setDialog("link"), mobileOnly: true },
    canLink && student && { key: "link-other", icon: FiLink, label: t("adminWhatsApp.inbox.link.other"), onSelect: () => setDialog("link") },
    conversation?.linked && { key: "unlink", icon: FiXCircle, label: t("adminWhatsApp.inbox.unlink.button"), onSelect: () => setDialog("unlink") },
    { key: "copy", icon: FiCopy, label: t("adminWhatsApp.inbox.copyPhone"), onSelect: copyPhone },
    student?._id && {
      key: "resubscribe",
      icon: FiRefreshCw,
      label: t("adminWhatsApp.inbox.resubscribe"),
      hint: t("adminWhatsApp.inbox.resubscribeHint"),
      disabled: !canResubscribe,
      onSelect: () => setDialog("resubscribe"),
      separated: true,
    },
  ].filter(Boolean);
  const subParts = [
    conversation && !student ? t("adminWhatsApp.inbox.noStudent") : "",
    conversation?.linked
      ? (conversation.linkedByName ? t("adminWhatsApp.inbox.linkedBy", { name: conversation.linkedByName }) : t("adminWhatsApp.inbox.linked"))
      : "",
    Number(conversation?.otherStudents) > 0 ? t("adminWhatsApp.inbox.otherStudents", { count: conversation.otherStudents }) : "",
  ].filter(Boolean);

  return (
    <section className="wai-thread" aria-label={t("adminWhatsApp.inbox.threadLabel")}>
      <header className="wai-thread__head">
        <button type="button" className="wai-icon-btn wai-thread__back" onClick={onBack} aria-label={t("adminWhatsApp.inbox.back")} title={t("adminWhatsApp.inbox.back")}>
          <FiArrowLeft className="wai-rtl-flip" aria-hidden="true" />
        </button>
        <ConversationAvatar conversation={conversation || { phone }} size="sm" />
        <div className="wai-thread__who">
          <h2 className="wai-thread__name">
            <span className="wai-thread__title" dir="auto">{name || t("adminWhatsApp.inbox.unknown")}</span>
            <StatusTag conversation={conversation} />
          </h2>
          <p className="wai-thread__sub">
            <span className="wai-thread__sub-desktop">
              <span dir="ltr">{formatWhatsAppPhone(phone)}</span>
              {subParts.map((part) => <span key={part}> · {part}</span>)}
            </span>
            {conversation && <span className="wai-thread__sub-mobile">{windowText(t, info, forcedClosed)}</span>}
          </p>
        </div>
        {conversation && <WindowPill info={info} forcedClosed={forcedClosed} />}
        {copied && <span className="wai-copied" role="status">{t(`adminWhatsApp.inbox.${copied}`)}</span>}
        {profilePath && (
          <Link className="wai-icon-btn wai-thread__action" to={profilePath} aria-label={t("adminWhatsApp.inbox.studentProfile")} title={t("adminWhatsApp.inbox.studentProfile")}>
            <FiUser aria-hidden="true" />
          </Link>
        )}
        {canLink && !student && (
          <button type="button" className="wai-icon-btn wai-thread__action" onClick={() => setDialog("link")} aria-label={t("adminWhatsApp.inbox.link.button")} title={t("adminWhatsApp.inbox.link.button")}>
            <FiUserPlus aria-hidden="true" />
          </button>
        )}
        <ThreadMenu items={menuItems} />
        {progress > 0 && (
          <span className={`wai-thread__bar${info.closingSoon ? " wai-thread__bar--soon" : ""}`} aria-hidden="true">
            <span style={{ width: `${progress}%` }} />
          </span>
        )}
      </header>

      <div className="wai-thread__body">
        <div
          className="wai-thread__scroll"
          ref={scrollRef}
          onScroll={onScroll}
          role="log"
          aria-label={t("adminWhatsApp.inbox.messagesLabel")}
          aria-busy={thread.status === "loading"}
        >
          {thread.status === "ready" && thread.hasMore && (
            <div className="wai-thread__older">
              <button type="button" className="wai-chip" onClick={loadOlder} disabled={older.loading}>
                {older.loading ? t("adminWhatsApp.inbox.loadingOlder") : t("adminWhatsApp.inbox.loadOlder")}
              </button>
              {older.error && <span className="wai-tpl__error" role="alert">{older.error}</span>}
            </div>
          )}
          {thread.status === "loading" && (
            <div className="wai-thread__skeleton" aria-hidden="true">
              <span className="wai-skeleton wai-skeleton-bubble" />
              <span className="wai-skeleton wai-skeleton-bubble wai-skeleton-bubble--out" />
              <span className="wai-skeleton wai-skeleton-bubble" />
            </div>
          )}
          {thread.status === "error" && (
            <div className="wai-thread__state" role="alert">
              <p>{t(`adminWhatsApp.inbox.${thread.error === "notFound" ? "notFound" : "threadLoadError"}`)}</p>
              {thread.error !== "notFound" && (
                <button type="button" className="wai-btn" onClick={retryLoad}>
                  <FiRefreshCw aria-hidden="true" /> {t("adminWhatsApp.inbox.retry")}
                </button>
              )}
            </div>
          )}
          {thread.status === "ready" && thread.messages.length === 0 && (
            <p className="wai-thread__state">{t("adminWhatsApp.inbox.noMessages")}</p>
          )}
          {items.map((item) => (item.type === "day" ? (
            <div key={item.key} className="wai-day">
              <span>
                {dayKind(item.at, now) === "today" && t("adminWhatsApp.inbox.today")}
                {dayKind(item.at, now) === "yesterday" && t("adminWhatsApp.inbox.yesterday")}
                {dayKind(item.at, now) === "date" && formatDayDate(item.at, language, now)}
              </span>
            </div>
          ) : (
            // Clé stable entre la bulle locale « en cours d'envoi » et le message confirmé (même clientId).
            <MessageBubble
              key={item.message.clientId ? `client:${item.message.clientId}` : item.key}
              message={item.message}
              language={language}
              onRetry={retry}
              first={item.first}
              last={item.last}
              animate={Date.parse(item.message.at) > openedAt}
            />
          )))}
        </div>
        {(awayFromBottom || newCount > 0) && thread.status === "ready" && (
          <button
            type="button"
            className="wai-down"
            onClick={scrollToBottom}
            aria-label={newCount > 0 ? `${t("adminWhatsApp.inbox.scrollDown")} · ${t("adminWhatsApp.inbox.newCount", { count: newCount })}` : t("adminWhatsApp.inbox.scrollDown")}
            title={t("adminWhatsApp.inbox.scrollDown")}
          >
            <FiChevronDown aria-hidden="true" />
            {newCount > 0 && <span className="wai-unread" aria-hidden="true">{newCount > 99 ? "99+" : newCount}</span>}
          </button>
        )}
      </div>

      {banner && (
        <div className="wai-banner" role="alert">
          <FiAlertTriangle aria-hidden="true" />
          <span>{t(`adminWhatsApp.inbox.banner.${banner}`)}</span>
          <button type="button" className="wai-icon-btn" onClick={() => setBanner("")} aria-label={t("adminWhatsApp.inbox.dismiss")}>
            <FiX aria-hidden="true" />
          </button>
        </div>
      )}

      {thread.status === "ready" && conversation && (windowOpen ? (
        <>
          {warningKey && (
            <div className="wai-warning">
              <p role="note">
                <FiAlertTriangle aria-hidden="true" />
                {t(`adminWhatsApp.inbox.consentWarning.${warningKey}`)}
              </p>
            </div>
          )}
          <MessageComposer phone={phone} onSend={send} />
        </>
      ) : (
        <div className="wai-closed">
          <p>
            <FiLock aria-hidden="true" />
            <span>
              <strong>{t("adminWhatsApp.inbox.closed.title")}</strong>{" "}
              {info.neverOpened && !forcedClosed ? t("adminWhatsApp.inbox.closed.never") : t("adminWhatsApp.inbox.closed.text")}
            </span>
          </p>
          <div className="wai-closed__action">
            <button
              type="button"
              className="wai-btn wai-btn--primary"
              onClick={() => setDialog("template")}
              disabled={!canSendTemplate}
              aria-describedby={canSendTemplate ? undefined : reasonId}
            >
              <FiFileText aria-hidden="true" /> {t("adminWhatsApp.inbox.sendTemplate")}
            </button>
            {!canSendTemplate && <span id={reasonId} className="wai-closed__reason">{templateBlockedText(t, conversation)}</span>}
          </div>
        </div>
      ))}

      {dialog === "template" && (
        <TemplateDialog phone={phone} conversation={conversation} onClose={() => setDialog("")} onSent={onTemplateSent} />
      )}
      {dialog === "link" && (
        <LinkStudentDialog phone={phone} onClose={() => setDialog("")} onLinked={onLinkChanged} />
      )}
      {dialog === "unlink" && (
        <UnlinkDialog phone={phone} studentName={name} onClose={() => setDialog("")} onUnlinked={onLinkChanged} />
      )}
      {dialog === "resubscribe" && student?._id && (
        // Numéro lié à la main : le numéro du profil peut être différent, il n'est pas affiché.
        <WhatsAppResubscribeDialog
          student={{ ...student, phone: conversation?.linked ? "" : phone }}
          onClose={() => setDialog("")}
          onDone={onResubscribed}
        />
      )}
    </section>
  );
}
