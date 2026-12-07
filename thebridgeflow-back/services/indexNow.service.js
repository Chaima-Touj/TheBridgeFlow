/* IndexNow : toutes les 15 minutes, signale aux moteurs (api.indexnow.org,
   partagé par Bing, Yandex, Seznam, Naver…) les pages publiques dont le
   contenu a changé depuis le passage précédent (premier passage : les 30
   dernières minutes). Actif seulement en production pour https://9antra.tn
   (voir utils/indexNow.js). Ne lève jamais d'erreur ; une ligne de journal
   par envoi ; rien n'est envoyé si rien n'a changé ; un 429 met les envois en
   pause (les contenus en attente partent au passage suivant). */
import Formation from "../models/formation.model.js";
import Offer from "../models/offers.model.js";
import Event from "../models/event.model.js";
import News from "../models/news.model.js";
import StudentWork from "../models/studentWork.model.js";
import { publicOfferFilter } from "../utils/offerQuery.js";
import {
  INDEXNOW_ENDPOINT, INDEXNOW_FIRST_WINDOW_MS, INDEXNOW_INTERVAL_MS,
  collectIndexNowUrls, indexNowConfig, indexNowOutcome, indexNowPayload, nextBackoffMs,
} from "../utils/indexNow.js";

const REQUEST_TIMEOUT_MS = 15 * 1000;
const FIRST_RUN_DELAY_MS = 60 * 1000;

// Contenus publics modifiés depuis `since` (mêmes filtres que les pages publiques).
async function loadChangedContent(since) {
  const changed = { updatedAt: { $gt: since } };
  const [formations, offers, events, news, studentWorks] = await Promise.all([
    Formation.find(changed).select("slug").lean(),
    Offer.find({ $and: [publicOfferFilter(), changed] }).select("_id").lean(),
    Event.find({ ...changed, status: { $in: ["published", "cancelled"] } }).select("_id").lean(),
    News.find({ $and: [{ $or: [{ status: "published" }, { status: { $exists: false } }] }, changed] }).select("_id").lean(),
    StudentWork.find({ ...changed, isPublished: true }).select("_id kind").lean(),
  ]);
  return { formations, offers, events, news, studentWorks };
}

export function createIndexNowJob({
  env = process.env,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  loadChanged = loadChangedContent,
  logger = console,
} = {}) {
  const config = indexNowConfig(env);
  let since = new Date(now() - INDEXNOW_FIRST_WINDOW_MS);
  let backoffMs = 0;
  let pausedUntil = 0;
  let running = false;

  async function run() {
    if (!config.enabled || running || now() < pausedUntil) return null;
    running = true;
    const startedAt = new Date(now());
    try {
      const urlList = collectIndexNowUrls({ siteUrl: config.siteUrl, ...(await loadChanged(since)) });
      if (!urlList.length) {
        since = startedAt;
        return { submitted: 0 };
      }
      let status = 0;
      let retryAfter = null;
      try {
        const response = await fetchImpl(INDEXNOW_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json; charset=utf-8" },
          body: JSON.stringify(indexNowPayload(config, urlList)),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        status = response.status;
        retryAfter = response.headers?.get?.("retry-after") ?? null;
      } catch (error) {
        logger.error(`[indexnow] ${urlList.length} adresse(s) non envoyée(s) : ${error.message}`);
        return { submitted: 0, status: 0 };
      }
      const outcome = indexNowOutcome(status);
      if (outcome.backoff) {
        backoffMs = nextBackoffMs(backoffMs, retryAfter);
        pausedUntil = now() + backoffMs;
      } else {
        backoffMs = 0;
      }
      if (outcome.advance) since = startedAt;
      const line = `[indexnow] ${urlList.length} adresse(s) soumise(s) : HTTP ${status}${outcome.backoff ? `, pause de ${Math.round(backoffMs / 60000)} min` : ""}`;
      if (outcome.ok) logger.log(line);
      else logger.error(line);
      return { submitted: outcome.ok ? urlList.length : 0, status };
    } catch (error) {
      logger.error(`[indexnow] Lecture des contenus modifiés impossible : ${error.message}`);
      return null;
    } finally {
      running = false;
    }
  }

  return { config, run };
}

/** Lance le travail périodique (production uniquement) ; null si désactivé. */
export function startIndexNowJob(options = {}) {
  const job = createIndexNowJob(options);
  if (!job.config.enabled) return null;
  const safeRun = () => { job.run().catch(() => {}); };
  const first = setTimeout(safeRun, FIRST_RUN_DELAY_MS);
  const timer = setInterval(safeRun, INDEXNOW_INTERVAL_MS);
  first.unref?.();
  timer.unref?.();
  return { ...job, stop: () => { clearTimeout(first); clearInterval(timer); } };
}
