import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { normalizeObjectId } from "./panelUtils.js";

/**
 * Élément ouvert à côté de la liste, gardé dans l'URL (?campaign=… ou
 * ?student=…) : lien direct, retour arrière du navigateur.
 * - ordinateur : sans choix dans l'URL, le premier élément est affiché ; il ne
 *   change plus ensuite, même si l'ordre de la liste change ;
 * - mobile : la liste seule, puis le détail en plein écran.
 */
export default function usePanelSelection({ param, items, mobile, reset = [] }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlId = normalizeObjectId(searchParams.get(param));
  const [pinnedId, setPinnedId] = useState("");
  const defaultId = items.some((item) => String(item._id) === pinnedId) ? pinnedId : String(items[0]?._id || "");
  if (defaultId !== pinnedId) setPinnedId(defaultId);
  const selectedId = urlId || (mobile ? "" : defaultId);

  // Part de l'adresse actuelle du navigateur : les transitions de React Router
  // peuvent laisser searchParams en retard.
  const change = (values, options) => setSearchParams(() => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next;
  }, options);

  // Une entrée d'historique en ouvrant depuis la liste (retour arrière = retour
  // à la liste sur mobile), remplacement ensuite.
  const open = (id) => {
    const current = normalizeObjectId(new URLSearchParams(window.location.search).get(param));
    if (current === String(id)) return;
    const cleared = Object.fromEntries(reset.map((key) => [key, ""]));
    change({ ...cleared, [param]: String(id) }, current
      ? { replace: true, state: location.state }
      : { state: { panelOpenedFromList: true } });
  };

  const close = () => {
    if (location.state?.panelOpenedFromList) navigate(-1);
    else change({ ...Object.fromEntries(reset.map((key) => [key, ""])), [param]: "" }, { replace: true });
  };

  const setValues = (values) => change(values, { replace: true, state: location.state });

  return { searchParams, urlId, selectedId, open, close, setValues };
}

/**
 * Mobile : le détail couvre la liste. Le curseur du clavier passe sur le bouton
 * retour à l'ouverture, puis revient sur la ligne à la fermeture.
 */
export function useDetailFocus({ panelRef, mobile, openId }) {
  const previousRef = useRef("");
  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = mobile ? openId : "";
    if (!mobile || previous === openId) return;
    const target = openId
      ? panelRef.current?.querySelector(".wai-thread__back")
      : panelRef.current?.querySelector(`[data-row-id="${previous}"]`);
    target?.focus({ preventScroll: true });
  }, [panelRef, mobile, openId]);
}
