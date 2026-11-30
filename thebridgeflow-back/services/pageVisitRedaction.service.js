import PageVisit from "../models/pageVisit.model.js";
import { TRACKED_PATH_REDACTIONS } from "../utils/trackingPath.js";

/* Nettoyage des visites enregistrées avant le masquage des chemins (voir
   utils/trackingPath.js) : les liens de réinitialisation et de désinscription
   (jeton) et la page de vérification (email) sont réécrits sous leur forme
   masquée. Exécuté au démarrage, en arrière-plan ; idempotent : les chemins
   déjà masqués sont exclus du filtre, un second passage ne modifie rien. */
export async function redactStoredPageVisitPaths() {
  const report = { total: 0 };
  for (const { pattern, replacement } of TRACKED_PATH_REDACTIONS) {
    const { modifiedCount = 0 } = await PageVisit.updateMany(
      { path: { $regex: pattern, $ne: replacement } },
      { $set: { path: replacement } },
    );
    report[replacement] = modifiedCount;
    report.total += modifiedCount;
  }
  return report;
}
