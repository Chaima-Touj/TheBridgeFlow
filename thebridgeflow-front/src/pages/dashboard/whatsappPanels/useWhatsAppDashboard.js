import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { whatsappService } from "../../../services/whatsapp.service.js";
import { startVisiblePolling } from "../../../utils/visiblePolling.js";
import { campaignTotals, optOutFromConsent, replaceById, retryOutcome } from "./panelUtils.js";

const REFRESH_MS = 30_000;
const EMPTY = { loaded: false, error: "", campaigns: [], optedOut: [], sending: null };
const sameTotals = (a, b) => Object.keys(a).every((key) => a[key] === b[key]);

/**
 * Données de la page WhatsApp hors conversations : campagnes, désinscriptions,
 * état de l'envoi. live : section « Campagnes » ou « Désinscriptions » ouverte,
 * rafraîchie toutes les 30 s (en pause si l'onglet du navigateur est caché).
 */
export default function useWhatsAppDashboard({ live }) {
  const { t } = useTranslation();
  const [state, setState] = useState(EMPTY);
  const [resuming, setResuming] = useState(false);
  const [resumeError, setResumeError] = useState("");
  // Relances de cette visite : { [campagne]: { running, error, outcome } }.
  const [retries, setRetries] = useState({});
  // Augmente après une action qui change des messages : le détail se recharge.
  const [revision, setRevision] = useState(0);
  // Une réponse demandée avant la dernière appliquée (ou avant une action de
  // l'admin) est ignorée : elle remettrait d'anciennes valeurs.
  const requestedRef = useRef(0);
  const appliedRef = useRef(0);

  const load = useCallback(() => {
    requestedRef.current += 1;
    const request = requestedRef.current;
    const accept = () => {
      if (request <= appliedRef.current) return false;
      appliedRef.current = request;
      return true;
    };
    whatsappService.getDashboard()
      .then(({ data }) => {
        if (!accept()) return;
        setState({
          loaded: true,
          error: "",
          campaigns: data?.campaigns || [],
          optedOut: data?.optedOut || [],
          sending: data?.sending || null,
        });
      })
      .catch((error) => {
        if (!accept()) return;
        const message = error?.response?.data?.message || t("adminWhatsApp.loadError");
        setState((current) => ({ ...current, error: message }));
      });
  }, [t]);

  useEffect(() => {
    if (live) return startVisiblePolling(load, REFRESH_MS, { immediate: true });
    load();
    return undefined;
  }, [load, live]);

  const update = useCallback((change) => {
    appliedRef.current = requestedRef.current;
    setState((current) => ({ ...current, ...change(current) }));
  }, []);

  // Compteurs lus avec le détail d'une campagne : la liste affiche les mêmes.
  const syncTotals = useCallback((campaignId, totals) => {
    if (!totals) return;
    setState((current) => {
      const campaign = current.campaigns.find((entry) => String(entry._id) === String(campaignId));
      if (!campaign || sameTotals(campaignTotals(campaign), campaignTotals({ totals }))) return current;
      return { ...current, campaigns: replaceById(current.campaigns, { ...campaign, totals }) };
    });
  }, []);

  // Fiche de consentement lue ou modifiée : la ligne de l'étudiant suit.
  const syncStudent = useCallback((consent) => {
    const row = optOutFromConsent(consent);
    if (!row) return;
    setState((current) => {
      const known = current.optedOut.find((entry) => String(entry._id) === String(row._id));
      if (!known || (known.status === row.status && known.changedAt === row.changedAt)) return current;
      return { ...current, optedOut: replaceById(current.optedOut, row) };
    });
  }, []);

  const resume = async () => {
    setResuming(true);
    setResumeError("");
    try {
      const { data } = await whatsappService.resume();
      update((current) => ({ sending: data?.sending || current.sending }));
      setRevision((value) => value + 1);
    } catch (error) {
      setResumeError(error?.response?.data?.message || t("adminWhatsApp.resumeError"));
    } finally {
      setResuming(false);
    }
  };

  const retryFailed = async (campaignId, failedBefore) => {
    const set = (value) => setRetries((current) => ({ ...current, [campaignId]: { running: false, error: "", outcome: null, ...value } }));
    set({ running: true });
    try {
      const { data } = await whatsappService.retryFailed(campaignId);
      const outcome = retryOutcome(failedBefore, { requeued: Number(data?.requeued) || 0, uncertain: Number(data?.uncertain) || 0, failed: data?.failed });
      update((current) => {
        const campaign = current.campaigns.find((entry) => String(entry._id) === String(campaignId));
        if (!campaign) return {};
        const totals = campaignTotals(campaign);
        return {
          campaigns: replaceById(current.campaigns, {
            ...campaign,
            totals: { ...totals, failed: outcome.remaining, pending: totals.pending + outcome.requeued },
          }),
          sending: current.sending && { ...current.sending, pending: (current.sending.pending || 0) + outcome.requeued },
        };
      });
      set({ outcome });
      setRevision((value) => value + 1);
    } catch (error) {
      set({ error: error?.response?.data?.message || t("adminWhatsApp.retryFailedError") });
    }
  };

  return { ...state, reload: load, resume, resuming, resumeError, retries, retryFailed, revision, syncTotals, syncStudent };
}
