import { useEffect, useRef } from "react";

// Raccourci « / » : rien si l'admin écrit déjà quelque part ou si une fenêtre est ouverte.
const isTypingTarget = (element) => Boolean(element?.closest?.("input, textarea, select, [contenteditable='true']"));

/**
 * Clavier d'une liste avec recherche (conversations, campagnes, désinscriptions) :
 * « / » place le curseur dans la recherche, flèche bas passe à la première ligne,
 * Échap vide la recherche ; flèches, Début et Fin circulent entre les lignes.
 * rowSelector : sélecteur des lignes (boutons) dans la liste.
 */
export default function useListKeyboard({ rowSelector, search, onSearchChange }) {
  const searchRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (isTypingTarget(document.activeElement) || document.querySelector(".modal-card")) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const rows = () => Array.from(listRef.current?.querySelectorAll(rowSelector) || []);

  const onListKeyDown = (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = rows();
    const index = items.indexOf(document.activeElement);
    if (index < 0 || !items.length) return;
    event.preventDefault();
    let next = index + (event.key === "ArrowDown" ? 1 : -1);
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = items.length - 1;
    items[Math.max(0, Math.min(items.length - 1, next))].focus();
  };

  const onSearchKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      const first = rows()[0];
      if (first) {
        event.preventDefault();
        first.focus();
      }
    } else if (event.key === "Escape" && search) {
      event.preventDefault();
      onSearchChange("");
    }
  };

  return { searchRef, listRef, onListKeyDown, onSearchKeyDown };
}
