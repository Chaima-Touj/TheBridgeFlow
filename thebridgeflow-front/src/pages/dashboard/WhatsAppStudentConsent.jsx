import { useEffect, useState } from "react";
import { FiAlertTriangle, FiMessageCircle, FiRefreshCw } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import Modal from "../../components/common/Modal.jsx";
import { whatsappService } from "../../services/whatsapp.service.js";
import { ConsentTimeline, LoadError, StudentSummary } from "./whatsappPanels/panelParts.jsx";
import { conversationPath, optOutFromConsent, pendingDeadline } from "./whatsappPanels/panelUtils.js";
import "./whatsappPanels/WhatsAppPanels.css";

/**
 * Fenêtre de confirmation du réabonnement : rappelle de ne le faire que si
 * l'étudiant l'a demandé, et que l'admin et la date sont enregistrés.
 */
export function WhatsAppResubscribeDialog({ student, onClose, onDone }) {
  const { t } = useTranslation();
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setSaving(true);
    setError("");
    try {
      const { data } = await whatsappService.resubscribe(student._id);
      onDone(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || t("adminWhatsApp.resubscribeError"));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t("adminWhatsApp.resubscribeTitle")}
      onClose={saving ? () => {} : onClose}
      maxWidth={480}
      overlayClassName="wac-modal"
      footer={(
        <>
          <button type="button" className="wai-btn wai-btn--ghost" onClick={onClose} disabled={saving}>
            {t("adminWhatsApp.cancel")}
          </button>
          <button type="button" className="wai-btn wai-btn--primary" onClick={submit} disabled={!confirmed || saving}>
            {saving ? t("adminWhatsApp.resubscribing") : t("adminWhatsApp.resubscribeConfirm")}
          </button>
        </>
      )}
    >
      <StudentSummary name={student.name} phone={student.phone} status={student.status || student.consentStatus} />
      <p className="wai-note" role="note">
        <FiAlertTriangle aria-hidden="true" />
        <span>{t("adminWhatsApp.resubscribeWarning")}</span>
      </p>
      <label className="wac-check">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>{t("adminWhatsApp.resubscribeCheckbox")}</span>
      </label>
      <p className="wai-muted">{t("adminWhatsApp.resubscribeAudit")}</p>
      {error && <p className="wac-modal__error" role="alert">{error}</p>}
    </Modal>
  );
}

/** Abonnement WhatsApp d'un étudiant : statut, historique, conversation, « Réabonner ». */
export default function WhatsAppStudentConsent({ studentId, language, onClose, onChanged }) {
  const { t } = useTranslation();
  const [state, setState] = useState({ loading: true, error: "", data: null });
  const [reloadToken, setReloadToken] = useState(0);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let active = true;
    whatsappService.getStudentConsent(studentId)
      .then(({ data }) => { if (active) setState({ loading: false, error: "", data }); })
      .catch((requestError) => {
        if (active) setState({ loading: false, error: requestError.response?.data?.message || t("adminWhatsApp.consentLoadError"), data: null });
      });
    return () => { active = false; };
  }, [studentId, reloadToken, t]);

  const student = state.data?.student;
  const conversationPhone = state.data?.conversationPhone;
  const canResubscribe = Boolean(student) && student.status !== "subscribed";

  if (confirming && student) {
    return (
      <WhatsAppResubscribeDialog
        student={student}
        onClose={() => {
          setConfirming(false);
          setReloadToken((value) => value + 1);
        }}
        onDone={(data) => {
          setConfirming(false);
          setState({ loading: false, error: "", data });
          onChanged?.(data);
        }}
      />
    );
  }

  return (
    <Modal
      title={t("adminWhatsApp.consentTitle")}
      onClose={onClose}
      maxWidth={500}
      overlayClassName="wac-modal"
      footer={canResubscribe || conversationPhone ? (
        <>
          {canResubscribe && (
            <button type="button" className="wai-btn" onClick={() => setConfirming(true)}>
              <FiRefreshCw aria-hidden="true" />{t("adminWhatsApp.resubscribe")}
            </button>
          )}
          {conversationPhone && (
            <Link className="wai-btn wai-btn--primary" to={conversationPath(conversationPhone)}>
              <FiMessageCircle aria-hidden="true" />{t("adminWhatsApp.panels.openConversation")}
            </Link>
          )}
        </>
      ) : null}
    >
      {state.loading && (
        <div className="wau-loading" aria-hidden="true">
          <span className="wai-skeleton wai-skeleton-line" />
          <span className="wai-skeleton wai-skeleton-line wai-skeleton-line--short" />
          <span className="wai-skeleton wai-skeleton-line" />
        </div>
      )}
      <LoadError
        message={state.error}
        onRetry={() => {
          setState({ loading: true, error: "", data: null });
          setReloadToken((value) => value + 1);
        }}
      />
      {student && (
        <>
          <StudentSummary name={student.name} phone={student.phone} status={student.status} />
          {student.status === "pending" && <p className="wai-muted">{t("adminWhatsApp.pendingExplanation")}</p>}
          <h3 className="wau-sub">{t("adminWhatsApp.history")}</h3>
          <ConsentTimeline history={state.data.history || []} deadline={pendingDeadline(optOutFromConsent(state.data))} language={language} />
        </>
      )}
    </Modal>
  );
}
