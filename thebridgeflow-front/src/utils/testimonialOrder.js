/* Ordre d'affichage des témoignages vidéo (dashboard admin → Feedbacks).
   Les témoignages des trois catégories sont dans un seul tableau
   (SiteSettings.testimonialVideos) et le site les affiche dans l'ordre du
   tableau, filtrés par catégorie. Même règle que le backend
   (thebridgeflow-back/utils/testimonialOrder.js) : on réordonne les éléments
   d'une catégorie dans les places qu'ils occupent déjà. */

/** Déplace `id` à la position `toIndex` (bornée) ; renvoie un nouveau tableau. */
export function moveId(ids, id, toIndex) {
  const from = ids.indexOf(id);
  if (from < 0) return ids;
  const target = Math.max(0, Math.min(ids.length - 1, toIndex));
  if (target === from) return ids;
  const next = ids.filter((value) => value !== id);
  next.splice(target, 0, id);
  return next;
}

/** Applique le nouvel ordre `ids` aux témoignages de `category` ; les autres
    catégories gardent leurs places. Liste inchangée si `ids` ne correspond
    pas exactement aux témoignages de la catégorie. */
export function applyCategoryOrder(list, category, ids) {
  const slots = [];
  const byId = new Map();
  list.forEach((item, index) => {
    if (item.category !== category) return;
    slots.push(index);
    byId.set(item._id, item);
  });
  if (ids.length !== byId.size || new Set(ids).size !== ids.length || ids.some((id) => !byId.has(id))) return list;
  const next = [...list];
  slots.forEach((slot, position) => { next[slot] = byId.get(ids[position]); });
  return next;
}

export const sameOrder = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);
