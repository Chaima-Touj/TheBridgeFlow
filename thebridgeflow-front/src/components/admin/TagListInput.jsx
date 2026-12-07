import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FiPlus, FiTag, FiX } from "react-icons/fi";
import { hasTagSeparator, mergeTags, splitTags } from "../../utils/tagList.js";
import "./TagListInput.css";

/* Champ d'étiquettes (technologies…) : on tape puis Entrée, virgule ou
   « Ajouter » ; une liste collée (« Angular 12, Spring Boot, JWT ») devient
   directement une étiquette par élément. Retour arrière dans un champ vide :
   retire la dernière étiquette. */
export default function TagListInput({ label, value = [], onChange, max = 20, maxLength = 60, placeholder = "", hint = "", badge = null }) {
  const id = useId();
  const inputRef = useRef(null);
  const [draft, setDraft] = useState("");
  const { t } = useTranslation();
  // Message d'état gardé sous forme de clés : il suit un changement de langue.
  const [notes, setNotes] = useState([]);

  const add = (text) => {
    const incoming = splitTags(text);
    if (!incoming.length) return;
    const { tags, added, rejected } = mergeTags(value, incoming, { max, maxLength });
    if (added) onChange(tags);
    const next = [];
    if (added) next.push(["tagListInput.added", { count: added }]);
    if (rejected.duplicates) next.push(["tagListInput.duplicates", { count: rejected.duplicates }]);
    if (rejected.tooLong) next.push(["tagListInput.tooLong", { count: rejected.tooLong, max: maxLength }]);
    if (rejected.overLimit) next.push(["tagListInput.overLimit", { count: rejected.overLimit, max }]);
    setNotes(next);
    setDraft("");
  };

  const remove = (tag) => {
    onChange(value.filter((item) => item !== tag));
    setNotes([["tagListInput.removed", { tag }]]);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add(draft);
    } else if (event.key === "Backspace" && !draft && value.length) {
      event.preventDefault();
      remove(value[value.length - 1]);
    }
  };

  const handlePaste = (event) => {
    const pasted = event.clipboardData?.getData("text") || "";
    if (!hasTagSeparator(pasted)) return;
    event.preventDefault();
    add(`${draft},${pasted}`);
  };

  const full = value.length >= max;
  const message = notes.map(([key, params]) => t(key, params)).join(t("tagListInput.separator"));

  return (
    <div className="tli">
      <div className="tli__head">
        <label className="tli__label" htmlFor={id}>{label}{badge}</label>
        <span className={`tli__count${full ? " is-full" : ""}`}>{value.length}/{max}</span>
      </div>
      <div className="tli__row">
        <div className="tli__box" onClick={(event) => { if (event.target === event.currentTarget) inputRef.current?.focus(); }}>
          <FiTag className="tli__icon" aria-hidden="true" />
          {value.length > 0 && (
            <ul className="tli__chips" aria-label={label}>
              {value.map((tag) => (
                <li className="tli__chip" key={tag}>
                  <span>{tag}</span>
                  <button type="button" aria-label={t("tagListInput.removeTag", { tag })} onClick={() => remove(tag)}><FiX aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={inputRef}
            id={id}
            className="tli__input"
            value={draft}
            maxLength={2000}
            disabled={full}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            onBlur={() => { if (draft.trim() && hasTagSeparator(draft)) add(draft); }}
            placeholder={full ? t("tagListInput.max", { max }) : value.length ? t("tagListInput.addAnother") : placeholder}
            aria-describedby={`${id}-hint`}
          />
        </div>
        <button type="button" className="tli__add" onClick={() => add(draft)} disabled={!draft.trim() || full}>
          <FiPlus aria-hidden="true" /> {t("tagListInput.add")}
        </button>
      </div>
      <p className="tli__hint" id={`${id}-hint`}>{hint}</p>
      <p className="tli__status" role="status" aria-live="polite">{message}</p>
    </div>
  );
}
