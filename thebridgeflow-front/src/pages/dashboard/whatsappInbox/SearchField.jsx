import { useRef } from "react";
import { FiSearch, FiX } from "react-icons/fi";
import { useTranslation } from "react-i18next";

/** Champ de recherche arrondi, avec bouton « effacer » et rappel du raccourci « / ». */
export default function SearchField({ value, onChange, placeholder, label, inputRef = null, onKeyDown, shortcut = false }) {
  const { t } = useTranslation();
  const ownRef = useRef(null);
  const ref = inputRef || ownRef;
  return (
    <div className="wai-search">
      <FiSearch className="wai-search__icon" aria-hidden="true" />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={label}
        maxLength={100}
      />
      <span className="wai-search__end">
        {value ? (
          <button
            type="button"
            className="wai-search__clear"
            onClick={() => { onChange(""); ref.current?.focus(); }}
            aria-label={t("adminWhatsApp.inbox.searchClear")}
            title={t("adminWhatsApp.inbox.searchClear")}
          >
            <FiX aria-hidden="true" />
          </button>
        ) : shortcut && (
          <kbd aria-hidden="true" title={t("adminWhatsApp.inbox.searchShortcut")}>/</kbd>
        )}
      </span>
    </div>
  );
}
