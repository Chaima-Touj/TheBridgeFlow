import { useEffect, useState } from "react";
import { FiRefreshCw, FiUserPlus } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { setWhatsAppUnread } from "../../../hooks/useWhatsAppUnread.js";
import { whatsappService } from "../../../services/whatsapp.service.js";
import { startVisiblePolling } from "../../../utils/visiblePolling.js";
import ConversationList from "./ConversationList.jsx";
import ConversationThread from "./ConversationThread.jsx";
import {
  INBOX_MAX_PAGE_SIZE,
  appendConversations,
  mergeConversationLists,
  nextPageNumber,
  normalizeInboxPhone,
  replaceConversation,
} from "./inboxUtils.js";
import "./WhatsAppInbox.css";

const LIST_POLL_MS = 10_000;
const CLOCK_TICK_MS = 15_000;
const SEARCH_DELAY_MS = 300;
const EMPTY_COUNTS = { all: 0, unread: 0, unknown: 0, unsubscribed: 0 };
const EMPTY_LIST = { key: "", conversations: [], total: 0, counts: EMPTY_COUNTS, error: "" };

/** Illustration de l'écran d'accueil : écran de discussion stylisé (dessin maison). */
function IntroIllustration() {
  return (
    <svg className="wai-intro__art" viewBox="0 0 250 170" aria-hidden="true" focusable="false">
      <circle className="wai-intro__halo" cx="125" cy="88" r="78" />
      <rect className="wai-intro__screen" x="55" y="38" width="140" height="92" rx="10" />
      <rect className="wai-intro__stand" x="42" y="130" width="166" height="9" rx="4.5" />
      <rect className="wai-intro__in" x="68" y="52" width="78" height="22" rx="7" />
      <rect className="wai-intro__line" x="76" y="60" width="50" height="5" rx="2.5" />
      <rect className="wai-intro__out" x="104" y="82" width="78" height="22" rx="7" />
      <rect className="wai-intro__line wai-intro__line--out" x="112" y="90" width="44" height="5" rx="2.5" />
      <rect className="wai-intro__in" x="68" y="110" width="52" height="12" rx="6" />
      <circle className="wai-intro__check" cx="194" cy="40" r="17" />
      <path className="wai-intro__tick" d="M186 40l6 6 10-11" />
      <path className="wai-intro__spark" d="M40 60l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" />
    </svg>
  );
}

/** Aucune conversation ouverte : illustration, raccourcis vers les filtres utiles. */
function InboxIntro({ counts, onFilter }) {
  const { t } = useTranslation();
  const unread = Number(counts?.unread) || 0;
  const unknown = Number(counts?.unknown) || 0;
  return (
    <section className="wai-thread wai-thread--empty" aria-label={t("adminWhatsApp.inbox.threadLabel")}>
      <div className="wai-intro">
        <IntroIllustration />
        <h2 className="wai-intro__title">{t("adminWhatsApp.inbox.intro.title")}</h2>
        <p className="wai-intro__text">{t("adminWhatsApp.inbox.intro.text")}</p>
        {(unread > 0 || unknown > 0) && (
          <div className="wai-intro__cuts">
            {unread > 0 && (
              <button type="button" className="wai-cut" onClick={() => onFilter("unread")}>
                <span className="wai-unread" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>
                {t("adminWhatsApp.inbox.intro.unread")}
                <span className="sr-only"> ({unread})</span>
              </button>
            )}
            {unknown > 0 && (
              <button type="button" className="wai-cut" onClick={() => onFilter("unknown")}>
                <FiUserPlus aria-hidden="true" />
                {t("adminWhatsApp.inbox.intro.unknown")}
                <span className="wai-cut__count">{unknown}</span>
              </button>
            )}
          </div>
        )}
        <p className="wai-intro__foot"><FiRefreshCw aria-hidden="true" />{t("adminWhatsApp.inbox.intro.foot")}</p>
      </div>
    </section>
  );
}

/**
 * Onglet « Conversations » : liste à gauche, fil à droite (plein écran sur
 * mobile). Le numéro sélectionné est dans l'URL (?phone=216…) : lien direct
 * depuis une notification, retour arrière du navigateur, partage.
 * banner : alertes de l'envoi (suspendu, limité…), affichées sous le titre de la liste.
 */
export default function WhatsAppInbox({ banner = null }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage || i18n.language;
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedPhone = normalizeInboxPhone(searchParams.get("phone"));

  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const listKey = `${filter}|${query}`;
  const [list, setList] = useState(EMPTY_LIST);
  const loading = list.key !== listKey;
  const [refreshToken, setRefreshToken] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  // Horloge partagée (heures de la liste, temps restant de la fenêtre).
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => startVisiblePolling(() => setNow(Date.now()), CLOCK_TICK_MS), []);

  // Recherche appliquée après une courte pause de frappe.
  useEffect(() => {
    const value = search.trim();
    if (value === query) return undefined;
    const timer = setTimeout(() => setQuery(value), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search, query]);

  // Première page + rafraîchissement toutes les 10 s (en pause si l'onglet est
  // caché). Une réponse d'un ancien filtre est ignorée (active = false).
  useEffect(() => {
    let active = true;
    let inFlight = false;
    const requestKey = listKey;
    const load = () => {
      if (inFlight) return;
      inFlight = true;
      whatsappService.getConversations({ filter, q: query || undefined, page: 1, limit: INBOX_MAX_PAGE_SIZE })
        .then(({ data }) => {
          if (!active) return;
          setWhatsAppUnread(data?.unreadConversations);
          const fresh = Array.isArray(data?.conversations) ? data.conversations : [];
          const total = Number(data?.total) || 0;
          setList((current) => {
            const previous = current.key === requestKey ? current.conversations : [];
            const complete = previous.length <= INBOX_MAX_PAGE_SIZE || fresh.length >= total;
            return {
              key: requestKey,
              conversations: mergeConversationLists(previous, fresh, { complete }),
              total,
              counts: { ...EMPTY_COUNTS, ...(data?.counts || {}) },
              error: "",
            };
          });
        })
        .catch((error) => {
          if (!active) return;
          const message = error?.response?.data?.message || t("adminWhatsApp.inbox.loadError");
          setList((current) => (current.key === requestKey
            ? { ...current, error: message }
            : { ...EMPTY_LIST, key: requestKey, error: message }));
        })
        .finally(() => { inFlight = false; });
    };
    const stop = startVisiblePolling(load, LIST_POLL_MS, { immediate: true });
    return () => {
      active = false;
      stop();
    };
  }, [listKey, filter, query, refreshToken, t]);

  const refreshList = () => setRefreshToken((value) => value + 1);

  const loadMore = () => {
    const requestKey = listKey;
    setLoadingMore(true);
    whatsappService.getConversations({
      filter,
      q: query || undefined,
      page: nextPageNumber(list.conversations.length, INBOX_MAX_PAGE_SIZE),
      limit: INBOX_MAX_PAGE_SIZE,
    })
      .then(({ data }) => {
        setList((current) => (current.key === requestKey
          ? {
            ...current,
            conversations: appendConversations(current.conversations, Array.isArray(data?.conversations) ? data.conversations : []),
            total: Number(data?.total) || current.total,
            counts: { ...current.counts, ...(data?.counts || {}) },
            error: "",
          }
          : current));
      })
      .catch(() => {
        setList((current) => (current.key === requestKey ? { ...current, error: t("adminWhatsApp.inbox.loadMoreError") } : current));
      })
      .finally(() => setLoadingMore(false));
  };

  // Sélection : une entrée d'historique en ouvrant un fil depuis la liste
  // (retour arrière = retour à la liste sur mobile), remplacement ensuite.
  const select = (phone) => {
    const current = new URLSearchParams(window.location.search);
    const hadSelection = Boolean(normalizeInboxPhone(current.get("phone")));
    if (current.get("phone") === phone) return;
    setSearchParams(() => {
      const next = new URLSearchParams(window.location.search);
      next.set("phone", phone);
      return next;
    }, hadSelection ? { replace: true, state: location.state } : { state: { inboxOpenedFromList: true } });
  };

  // Bouton retour (mobile) : revient à l'entrée d'historique de la liste si le
  // fil a été ouvert depuis celle-ci, sinon retire simplement ?phone=.
  const closeThread = () => {
    if (location.state?.inboxOpenedFromList) {
      navigate(-1);
      return;
    }
    setSearchParams(() => {
      const next = new URLSearchParams(window.location.search);
      next.delete("phone");
      return next;
    }, { replace: true });
  };

  const updateConversation = (conversation) => {
    setList((current) => ({ ...current, conversations: replaceConversation(current.conversations, conversation) }));
  };

  const selectedConversation = list.conversations.find((conversation) => conversation.phone === selectedPhone) || null;

  return (
    <div className={`wai${selectedPhone ? " wai--selected" : ""}`}>
      <ConversationList
        conversations={list.key === listKey ? list.conversations : []}
        counts={list.counts}
        total={list.key === listKey ? list.total : 0}
        filter={filter}
        onFilterChange={(value) => setFilter(value)}
        search={search}
        onSearchChange={setSearch}
        query={query}
        selectedPhone={selectedPhone}
        onSelect={select}
        loading={loading}
        error={list.error}
        onRetry={refreshList}
        onLoadMore={loadMore}
        loadingMore={loadingMore}
        now={now}
        language={language}
        banner={banner}
      />
      {selectedPhone ? (
        <ConversationThread
          key={selectedPhone}
          phone={selectedPhone}
          initialConversation={selectedConversation}
          now={now}
          language={language}
          onBack={closeThread}
          onConversationChange={updateConversation}
          onActivity={refreshList}
        />
      ) : (
        <InboxIntro counts={list.counts} onFilter={setFilter} />
      )}
    </div>
  );
}
