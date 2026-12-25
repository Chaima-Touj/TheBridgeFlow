import { FiCornerUpLeft, FiFileText, FiPaperclip, FiRefreshCw } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { formatWhatsAppPhone } from "../../../utils/whatsappDisplay.js";
import { Ticks } from "./MessageBubble.jsx";
import SearchField from "./SearchField.jsx";
import {
  INBOX_FILTERS,
  avatarTone,
  conversationTag,
  initials,
  listTimeLabel,
  tickState,
  windowDot,
  windowInfo,
} from "./inboxUtils.js";
import useListKeyboard from "./useListKeyboard.js";

/** Silhouette d'un numéro qui n'est lié à aucun étudiant (dessin maison, pas d'icône de marque). */
function UnknownPersonIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 12.6a4.6 4.6 0 1 0 0-9.2 4.6 4.6 0 0 0 0 9.2zM3.5 21.2c.6-4.1 4.1-6.6 8.5-6.6s7.9 2.5 8.5 6.6z" />
    </svg>
  );
}

/**
 * Avatar : initiales sur une teinte pastel stable (dérivée du nom), silhouette
 * si le numéro est inconnu ; pastille verte quand la fenêtre de 24 h est
 * ouverte (orange dans la dernière heure).
 */
export function ConversationAvatar({ conversation, size = "md", dot = null }) {
  const name = conversation?.student?.name || "";
  const letters = initials(name);
  const marker = dot ? <span className={`wai-avatar__dot wai-avatar__dot--${dot}`} /> : null;
  if (!letters) {
    return (
      <span className={`wai-avatar wai-avatar--${size} wai-avatar--unknown`} aria-hidden="true">
        <UnknownPersonIcon />
        {marker}
      </span>
    );
  }
  return (
    <span className={`wai-avatar wai-avatar--${size} wai-avatar--tone${avatarTone(name)}`} aria-hidden="true">
      {letters}
      {marker}
    </span>
  );
}

/** Aperçu du dernier message : icône (réponse par bouton, coches, actualité / modèle, pièce jointe) + texte. */
function LastMessagePreview({ lastMessage }) {
  const { t } = useTranslation();
  if (!lastMessage) return <span className="wai-conv__preview-text">{t("adminWhatsApp.inbox.noMessagesShort")}</span>;
  const { direction, kind } = lastMessage;
  let icon = null;
  if (direction === "out") icon = <Ticks state={tickState({ direction, status: lastMessage.status })} small />;
  else if (kind === "media") icon = <FiPaperclip aria-hidden="true" />;
  else if (kind === "button") icon = <FiCornerUpLeft className="wai-rtl-flip" aria-hidden="true" />;
  const kindIcon = direction === "out" && (kind === "news" || kind === "template") ? <FiFileText aria-hidden="true" /> : null;
  const text = kind === "media" && !lastMessage.preview ? t("adminWhatsApp.inbox.preview.media") : (lastMessage.preview || "");
  return (
    <>
      {icon}
      {kindIcon}
      <span className="wai-conv__preview-text" dir="auto">{text}</span>
    </>
  );
}

function ConversationItem({ conversation, selected, now, language, onSelect }) {
  const { t } = useTranslation();
  const name = conversation.student?.name || "";
  const tag = conversationTag(conversation);
  const unread = Math.max(0, Number(conversation.unreadCount) || 0);
  const time = listTimeLabel(conversation.lastMessageAt || conversation.lastMessage?.at, now, language);
  const timeText = time.kind === "yesterday" ? t("adminWhatsApp.inbox.yesterday") : time.text;
  const phone = formatWhatsAppPhone(conversation.phone);
  const dot = windowDot(windowInfo(conversation, now));
  return (
    <li>
      <button
        type="button"
        className={`wai-conv${selected ? " wai-conv--selected" : ""}${unread > 0 ? " wai-conv--unread" : ""}`}
        aria-current={selected ? "true" : undefined}
        title={name ? phone : undefined}
        onClick={() => onSelect(conversation.phone)}
      >
        <ConversationAvatar conversation={conversation} dot={dot} />
        <span className="wai-conv__body">
          <span className="wai-conv__row">
            {name
              ? <span className="wai-conv__name" dir="auto">{name}</span>
              : <span className="wai-conv__name" dir="ltr">{phone}</span>}
            {tag && <span className={`wai-tag wai-tag--${tag}`}>{t(`adminWhatsApp.inbox.tags.${tag}`)}</span>}
            {timeText && <time className="wai-conv__time" dateTime={conversation.lastMessageAt || undefined}>{timeText}</time>}
          </span>
          <span className="wai-conv__row">
            <span className="wai-conv__preview"><LastMessagePreview lastMessage={conversation.lastMessage} /></span>
            {unread > 0 && (
              <span className="wai-unread">
                <span aria-hidden="true">{unread > 99 ? "99+" : unread}</span>
                <span className="sr-only">{t("adminWhatsApp.inbox.unreadMessages", { count: unread })}</span>
              </span>
            )}
          </span>
          {dot && <span className="sr-only">{t(`adminWhatsApp.inbox.dot.${dot}`)}</span>}
        </span>
      </button>
    </li>
  );
}

export default function ConversationList({
  conversations,
  counts,
  total,
  filter,
  onFilterChange,
  search,
  onSearchChange,
  query,
  selectedPhone,
  onSelect,
  loading,
  error,
  onRetry,
  onLoadMore,
  loadingMore,
  now,
  language,
  banner = null,
}) {
  const { t } = useTranslation();
  const { searchRef, listRef, onListKeyDown, onSearchKeyDown } = useListKeyboard({ rowSelector: ".wai-conv", search, onSearchChange });
  const hasMore = conversations.length < total;
  const emptyKey = query ? "emptySearch" : filter === "all" ? "empty" : "emptyFilter";
  const unreadCount = Number(counts?.unread) || 0;

  return (
    <aside className="wai-list" aria-label={t("adminWhatsApp.inbox.listLabel")}>
      <div className="wai-list__head">
        <h2 className="wai-list__title">{t("adminWhatsApp.tabs.conversations")}</h2>
      </div>
      {banner}
      <div className="wai-list__top">
        <SearchField
          inputRef={searchRef}
          value={search}
          onChange={onSearchChange}
          onKeyDown={onSearchKeyDown}
          placeholder={t("adminWhatsApp.inbox.searchPlaceholder")}
          label={t("adminWhatsApp.inbox.searchLabel")}
          shortcut
        />
        <div className="wai-chips" role="group" aria-label={t("adminWhatsApp.inbox.filterLabel")}>
          {INBOX_FILTERS.map((key) => (
            <button
              key={key}
              type="button"
              className={`wai-chip${filter === key ? " wai-chip--active" : ""}`}
              aria-pressed={filter === key}
              onClick={() => onFilterChange(key)}
            >
              {t(`adminWhatsApp.inbox.filters.${key}`)}
              {key === "unread" && unreadCount > 0 && <span className="wai-chip__count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="wai-list__error" role="alert">
          <span>{error}</span>
          <button type="button" className="wai-link-btn" onClick={onRetry}>
            <FiRefreshCw aria-hidden="true" /> {t("adminWhatsApp.inbox.retry")}
          </button>
        </div>
      )}

      <div className="wai-list__scroll" aria-busy={loading}>
        {loading && conversations.length === 0 ? (
          <ul className="wai-list__items" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <li key={index} className="wai-conv wai-conv--skeleton">
                <span className="wai-avatar wai-avatar--md wai-skeleton" />
                <span className="wai-conv__body">
                  <span className="wai-skeleton wai-skeleton-line" />
                  <span className="wai-skeleton wai-skeleton-line wai-skeleton-line--short" />
                </span>
              </li>
            ))}
          </ul>
        ) : conversations.length === 0 ? (
          !error && <p className="wai-list__empty">{t(`adminWhatsApp.inbox.${emptyKey}`)}</p>
        ) : (
          <ul className="wai-list__items" ref={listRef} onKeyDown={onListKeyDown}>
            {conversations.map((conversation) => (
              <ConversationItem
                key={conversation.phone}
                conversation={conversation}
                selected={conversation.phone === selectedPhone}
                now={now}
                language={language}
                onSelect={onSelect}
              />
            ))}
          </ul>
        )}
        {hasMore && !loading && (
          <div className="wai-list__more">
            <button type="button" className="wai-btn" onClick={onLoadMore} disabled={loadingMore}>
              {loadingMore ? t("adminWhatsApp.inbox.loadingMore") : t("adminWhatsApp.inbox.loadMore")}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
