import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { FiSend, FiSmile } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { MESSAGE_COUNTER_FROM, MESSAGE_MAX_LENGTH, insertText } from "./inboxUtils.js";

// Brouillons par numéro, gardés le temps de la visite (changer de fil ne perd pas le texte).
const drafts = new Map();
const MAX_HEIGHT_PX = 124;
const DESKTOP_QUERY = "(min-width: 901px)";
const EMOJIS = ["🙂", "😊", "😀", "😉", "🙏", "👍", "👏", "🎉", "✅", "📅", "📍", "📎", "💡", "🔥", "⭐", "❤️", "👋", "🤝", "😅", "🤔", "📚", "🎓", "⏰", "✨"];
const EMOJI_COLUMNS = 8;

/**
 * Emojis courants : flèches pour se déplacer, Entrée pour insérer, Échap pour
 * fermer (le focus revient au bouton), clic à côté pour fermer.
 */
function EmojiPicker({ id, label, onPick, onClose, anchorRef }) {
  const panelRef = useRef(null);
  const closeOutside = useEffectEvent((event) => {
    if (panelRef.current?.contains(event.target) || anchorRef.current?.contains(event.target)) return;
    onClose(false);
  });

  // Une seule fois à l'ouverture (le fil se rafraîchit toutes les 10 s : le focus ne doit pas sauter).
  useEffect(() => {
    panelRef.current?.querySelector("button")?.focus();
    const onPointerDown = (event) => closeOutside(event);
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
      return;
    }
    if (event.key === "Tab") {
      onClose(false);
      return;
    }
    const buttons = Array.from(panelRef.current?.querySelectorAll("button") || []);
    const index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    const rtl = document.documentElement.dir === "rtl";
    const moves = {
      ArrowRight: rtl ? -1 : 1,
      ArrowLeft: rtl ? 1 : -1,
      ArrowDown: EMOJI_COLUMNS,
      ArrowUp: -EMOJI_COLUMNS,
    };
    let next = null;
    if (Object.hasOwn(moves, event.key)) next = index + moves[event.key];
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = buttons.length - 1;
    if (next === null) return;
    event.preventDefault();
    buttons[Math.max(0, Math.min(buttons.length - 1, next))].focus();
  };

  return (
    <div className="wai-emoji" id={id} role="group" aria-label={label} ref={panelRef} onKeyDown={onKeyDown}>
      {EMOJIS.map((emoji) => (
        <button key={emoji} type="button" onClick={() => onPick(emoji)}>{emoji}</button>
      ))}
    </div>
  );
}

/**
 * Zone de saisie : Entrée = envoyer, Maj+Entrée = retour à la ligne (Entrée
 * ignorée pendant une composition IME), hauteur qui suit le texte.
 */
export default function MessageComposer({ phone, onSend, disabled = false }) {
  const { t } = useTranslation();
  const hintId = useId();
  const emojiId = useId();
  const textareaRef = useRef(null);
  const emojiButtonRef = useRef(null);
  const caretRef = useRef(null);
  const [text, setText] = useState(() => drafts.get(phone) || "");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const length = text.length;
  const tooLong = length > MESSAGE_MAX_LENGTH;
  const canSend = !disabled && text.trim().length > 0 && !tooLong;

  // Hauteur ajustée au contenu (jusqu'à ~6 lignes, puis défilement interne) ;
  // curseur replacé après l'emoji inséré.
  useLayoutEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT_PX)}px`;
    if (caretRef.current !== null) {
      element.focus();
      element.setSelectionRange(caretRef.current, caretRef.current);
      caretRef.current = null;
    }
  }, [text]);

  // Focus à l'ouverture du fil sur ordinateur (sur mobile, le clavier ne s'ouvre pas tout seul).
  useEffect(() => {
    if (window.matchMedia?.(DESKTOP_QUERY).matches) textareaRef.current?.focus({ preventScroll: true });
  }, []);

  const update = (value) => {
    setText(value);
    if (value) drafts.set(phone, value);
    else drafts.delete(phone);
  };

  const submit = () => {
    if (!canSend) return;
    onSend(text.trim());
    update("");
    textareaRef.current?.focus();
  };

  const onKeyDown = (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submit();
  };

  const pickEmoji = (emoji) => {
    const element = textareaRef.current;
    const next = insertText(text, emoji, element?.selectionStart, element?.selectionEnd);
    caretRef.current = next.caret;
    setEmojiOpen(false);
    update(next.text);
  };

  const closeEmoji = (restoreFocus) => {
    setEmojiOpen(false);
    if (restoreFocus) emojiButtonRef.current?.focus();
  };

  return (
    <div className="wai-composer">
      {emojiOpen && (
        <EmojiPicker
          id={emojiId}
          label={t("adminWhatsApp.inbox.composer.emoji")}
          onPick={pickEmoji}
          onClose={closeEmoji}
          anchorRef={emojiButtonRef}
        />
      )}
      <div className="wai-composer__box">
        <button
          ref={emojiButtonRef}
          type="button"
          className="wai-icon-btn wai-composer__emoji"
          onClick={() => setEmojiOpen((open) => !open)}
          aria-label={t("adminWhatsApp.inbox.composer.emoji")}
          title={t("adminWhatsApp.inbox.composer.emoji")}
          aria-expanded={emojiOpen}
          aria-controls={emojiOpen ? emojiId : undefined}
          disabled={disabled}
        >
          <FiSmile aria-hidden="true" />
        </button>
        <textarea
          ref={textareaRef}
          className="wai-composer__field"
          rows={1}
          value={text}
          dir="auto"
          onChange={(event) => update(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("adminWhatsApp.inbox.composer.placeholder")}
          aria-label={t("adminWhatsApp.inbox.composer.label")}
          aria-describedby={hintId}
          aria-invalid={tooLong || undefined}
          disabled={disabled}
        />
      </div>
      <button
        type="button"
        className="wai-send"
        onClick={submit}
        disabled={!canSend}
        aria-label={t("adminWhatsApp.inbox.composer.send")}
        title={t("adminWhatsApp.inbox.composer.send")}
      >
        <FiSend className="wai-rtl-flip" aria-hidden="true" />
      </button>
      <span className="sr-only" id={hintId}>{t("adminWhatsApp.inbox.composer.hint")}</span>
      {length >= MESSAGE_COUNTER_FROM && (
        <span className={`wai-composer__counter${tooLong ? " wai-composer__counter--over" : ""}`} aria-live="polite">
          {tooLong
            ? t("adminWhatsApp.inbox.composer.tooLong", { count: length, max: MESSAGE_MAX_LENGTH })
            : t("adminWhatsApp.inbox.composer.counter", { count: length, max: MESSAGE_MAX_LENGTH })}
        </span>
      )}
    </div>
  );
}
