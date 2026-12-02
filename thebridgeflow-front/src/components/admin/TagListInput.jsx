import { useId, useRef, useState } from "react";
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
  const [message, setMessage] = useState("");

  const add = (text) => {
    const incoming = splitTags(text);
    if (!incoming.length) return;
    const { tags, added, rejected } = mergeTags(value, incoming, { max, maxLength });
    if (added) onChange(tags);
    const notes = [];
    if (added) notes.push(added === 1 ? "1 technologie ajoutée" : `${added} technologies ajoutées`);
    if (rejected.duplicates) notes.push(rejected.duplicates === 1 ? "1 déjà présente" : `${rejected.duplicates} déjà présentes`);
    if (rejected.tooLong) notes.push(`${rejected.tooLong} trop longue(s) (${maxLength} caractères max.)`);
    if (rejected.overLimit) notes.push(`limite de ${max} atteinte : ${rejected.overLimit} non ajoutée(s)`);
    setMessage(notes.join(" · "));
    setDraft("");
  };

  const remove = (tag) => {
    onChange(value.filter((item) => item !== tag));
    setMessage(`« ${tag} » retirée`);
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
                  <button type="button" aria-label={`Retirer ${tag}`} onClick={() => remove(tag)}><FiX aria-hidden="true" /></button>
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
            placeholder={full ? `Maximum ${max}` : value.length ? "Ajouter une autre…" : placeholder}
            aria-describedby={`${id}-hint`}
          />
        </div>
        <button type="button" className="tli__add" onClick={() => add(draft)} disabled={!draft.trim() || full}>
          <FiPlus aria-hidden="true" /> Ajouter
        </button>
      </div>
      <p className="tli__hint" id={`${id}-hint`}>{hint}</p>
      <p className="tli__status" role="status" aria-live="polite">{message}</p>
    </div>
  );
}
