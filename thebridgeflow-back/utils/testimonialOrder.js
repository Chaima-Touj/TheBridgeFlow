// Ordre d'affichage des témoignages vidéo d'une catégorie (Formations,
// Summer Camp, PFE). Les témoignages sont dans un seul tableau
// (SiteSettings.testimonialVideos) et le site les affiche dans l'ordre du
// tableau, filtrés par catégorie : on réordonne seulement les éléments de la
// catégorie, dans les places qu'ils occupent déjà, sans toucher aux autres.

export const TESTIMONIAL_CATEGORIES = ["summer-camp", "pfe", "formation", "unknown"];

const orderError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

/** Generic exact-list ordering for standalone collections. */
export function reorderByKey(list, ids, keyOf = (item) => String(item?._id), message = "Ordre invalide.") {
  if (!Array.isArray(ids) || ids.length > 1000 || ids.some((id) => typeof id !== "string")) {
    throw orderError(message, 400);
  }
  const byId = new Map((list || []).map((item) => [String(keyOf(item)), item]));
  const unique = new Set(ids);
  if (unique.size !== ids.length || ids.length !== byId.size || ids.some((id) => !byId.has(id))) {
    throw orderError("La liste des documents a changé entre-temps : rechargez la page puis recommencez.", 409);
  }
  return ids.map((id) => byId.get(id));
}

/**
 * @param {Array<{ _id: unknown, category: string }>} list  tableau actuel
 * @param {string} category  catégorie réordonnée
 * @param {string[]} ids  tous les identifiants de la catégorie, dans le nouvel ordre
 * @returns {Array} nouveau tableau (mêmes éléments, nouvel ordre)
 */
export function reorderTestimonials(list, category, ids) {
  if (!TESTIMONIAL_CATEGORIES.includes(category)) {
    throw orderError("Catégorie de témoignage invalide.", 400);
  }
  if (!Array.isArray(ids) || ids.length > 1000 || ids.some((id) => typeof id !== "string")) {
    throw orderError("Ordre des témoignages invalide.", 400);
  }

  const slots = [];
  const byId = new Map();
  list.forEach((item, index) => {
    if (item.category !== category) return;
    slots.push(index);
    byId.set(String(item._id), item);
  });

  // La liste envoyée doit contenir exactement les témoignages actuels de la
  // catégorie : sinon la page de l'admin n'est plus à jour (ajout ou
  // suppression entre-temps) et l'ordre enregistré serait faux.
  const unique = new Set(ids);
  if (unique.size !== ids.length || ids.length !== byId.size || ids.some((id) => !byId.has(id))) {
    throw orderError("La liste des témoignages a changé entre-temps : rechargez la page puis recommencez.", 409);
  }

  const next = [...list];
  slots.forEach((slot, position) => { next[slot] = byId.get(ids[position]); });
  return next;
}
