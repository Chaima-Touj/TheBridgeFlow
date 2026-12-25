import { useEffect, useRef, useCallback, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { FiX } from "react-icons/fi";
import "./Modal.css";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=\"hidden\"])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  "[tabindex]:not([tabindex=\"-1\"])",
].join(",");

// Éléments atteignables au clavier et visibles dans la carte.
function focusableIn(container) {
  if (!container) return [];
  return [...container.querySelectorAll(FOCUSABLE)].filter((element) => element.getClientRects().length > 0);
}

/**
 * Modal générique réutilisable (overlay + carte + header/body/footer).
 * Pattern repris de la modal déjà existante dans MyApplications.jsx (ma-overlay/ma-modal),
 * généralisé avec les classes CSS du thème plutôt que du contenu spécifique aux offres.
 */
export default function Modal({ title, onClose, children, footer, maxWidth = 520, className = "", overlayClassName = "", titleIcon = null, headerContent = null }) {
  const { t } = useTranslation();
  const overlayRef = useRef(null);
  const cardRef = useRef(null);
  const titleId = useId();
  // Élément actif avant l'affichage : un champ autoFocus prend le focus avant l'effet ci-dessous.
  const [opener] = useState(() => document.activeElement);
  const autoFocusedRef = useRef(null);

  // Focus : placé dans la fenêtre à l'ouverture (sauf si un champ autoFocus
  // l'a déjà pris), gardé dedans avec Tab / Maj+Tab, rendu au déclencheur à
  // la fermeture.
  useEffect(() => {
    const active = document.activeElement;
    const card = cardRef.current;
    const autoFocused = Boolean(card?.contains(active));
    const trigger = autoFocused ? opener : active;
    if (autoFocused) {
      autoFocusedRef.current = active;
    } else if (card) {
      const body = card.querySelector(".modal-body");
      // autoFocusedRef : StrictMode rejoue l'effet, le champ autoFocus garde la priorité.
      const target = autoFocusedRef.current || focusableIn(body)[0] || focusableIn(card)[0] || card;
      target.focus({ preventScroll: true });
    }
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [opener]);

  // Écouté sur le document : quand le bouton actif est désactivé ou retiré, le
  // focus retombe sur la page et la fenêtre ne recevrait plus la touche Tab.
  useEffect(() => {
    const handleTab = (e) => {
      if (e.key !== "Tab" || e.defaultPrevented) return;
      const card = cardRef.current;
      const overlays = document.querySelectorAll(".modal-overlay");
      if (!card || overlays[overlays.length - 1] !== overlayRef.current) return;
      const active = document.activeElement;
      const inside = card.contains(active);
      // Focus dans un autre élément affiché par-dessus : on ne le reprend pas.
      if (!inside && active && active !== document.body) return;
      const items = focusableIn(card);
      const first = items[0] || card;
      const last = items[items.length - 1] || card;
      if (!items.length || !inside) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus({ preventScroll: !items.length });
      } else if (e.shiftKey && (active === first || active === card)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleTab);
    return () => document.removeEventListener("keydown", handleTab);
  }, []);

  const handleOverlayClick = useCallback((e) => {
    if (e.target === overlayRef.current) onClose();
  }, [onClose]);

  useEffect(() => {
    const handleKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  // Lock body scroll while open — otherwise the page behind scrolls along
  // with (or instead of) the modal on touch devices.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  return (
    <div className={`modal-overlay ${overlayClassName}`} ref={overlayRef} onClick={handleOverlayClick} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className={`modal-card ${className}`} style={{ maxWidth }} ref={cardRef} tabIndex={-1}>
        <div className="modal-header">
          <h2 className="modal-title" id={titleId}>{titleIcon}{title}</h2>
          {headerContent}
          <button type="button" className="modal-close" onClick={onClose} aria-label={t("applications.closeModal")}>
            <FiX size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
