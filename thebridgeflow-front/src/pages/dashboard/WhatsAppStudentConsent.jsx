import { useEffect, useState } from "react";
import { FiAlertTriangle, FiClock, FiRefreshCw } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import Modal from "../../components/common/Modal.jsx";
import { whatsappService } from "../../services/whatsapp.service.js";
import {
  WHATSAPP_CONSENT_BADGES,
  formatWhatsAppPhone,
  whatsappConsentSourceKey,
} from "../../utils/whatsappDisplay.js";

function formatDate(value, locale) {
  if (!value) return "—";
  return new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

export function WhatsAppConsentBadge({ status }) {
  const { t } = useTranslation();
  if (!status) return <span className="admin-whatsapp__muted">—</span>;
  return (
    <span className={`badge ${WHATSAPP_CONSENT_BADGES[status] || "badge-muted"}`}>
      {t(`adminWhatsApp.consentStatus.${status}`)}
    </span>
  );
}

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
      titleIcon={<FiRefreshCw aria-hidden="true" />}
      onClose={saving ? () => {} : onClose}
      maxWidth={480}
      className="admin-whatsapp__modal"
      footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            {t("adminWhatsApp.cancel")}
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={!confirmed || saving}>
            {saving ? t("adminWhatsApp.resubscribing") : t("adminWhatsApp.resubscribeConfirm")}
          </button>
        </>
      )}
    >
      <div className="admin-whatsapp__dialog">
        <p className="admin-whatsapp__alert" role="note">
          <FiAlertTriangle aria-hidden="true" />
          {t("adminWhatsApp.resubscribeWarning")}
        </p>
        <p>
          <strong>{student.name || "—"}</strong>
          {" · "}
          <span dir="ltr">{formatWhatsAppPhone(student.phone)}</span>
        </p>
        <label className="af-checkbox-label admin-whatsapp__confirm">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          {t("adminWhatsApp.resubscribeCheckbox")}
        </label>
        <p className="admin-whatsapp__muted">{t("adminWhatsApp.resubscribeAudit")}</p>
        {error && <p className="admin-whatsapp__error-inline" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

/** Statut + historique du consentement WhatsApp d'un étudiant, avec « Réabonner ». */
export default function WhatsAppStudentConsent({ studentId, locale, onClose, onChanged }) {
  const { t } = useTranslation();
  // Chargé tant que la fiche affichée n'est pas celle de cet étudiant.
  const [state, setState] = useState({ key: "", error: "", data: null });
  const loading = state.key !== String(studentId);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let active = true;
    whatsappService.getStudentConsent(studentId)
      .then(({ data }) => { if (active) setState({ key: String(studentId), error: "", data }); })
      .catch((requestError) => {
        if (active) setState({ key: String(studentId), error: requestError.response?.data?.message || t("adminWhatsApp.consentLoadError"), data: null });
      });
    return () => { active = false; };
  }, [studentId, t]);

  const student = state.data?.student;
  const history = state.data?.history || [];

  if (confirming && student) {
    return (
      <WhatsAppResubscribeDialog
        student={student}
        onClose={() => setConfirming(false)}
        onDone={(data) => {
          setConfirming(false);
          setState({ key: String(studentId), error: "", data });
          onChanged?.(data.student);
        }}
      />
    );
  }

  return (
    <Modal
      title={t("adminWhatsApp.consentTitle")}
      titleIcon={<FiClock aria-hidden="true" />}
      onClose={onClose}
      maxWidth={560}
      className="admin-whatsapp__modal"
      footer={student && student.status !== "subscribed" ? (
        <button type="button" className="btn btn-primary" onClick={() => setConfirming(true)}>
          <FiRefreshCw aria-hidden="true" /> {t("adminWhatsApp.resubscribe")}
        </button>
      ) : null}
    >
      {loading && <div className="sd-skeleton" style={{ height: 140 }} />}
      {!loading && state.error && <p className="admin-whatsapp__error-inline" role="alert">{state.error}</p>}
      {student && !loading && (
        <div className="admin-whatsapp__consent">
          <dl className="admin-whatsapp__consent-facts">
            <div><dt>{t("adminWhatsApp.student")}</dt><dd>{student.name || "—"}</dd></div>
            <div><dt>{t("adminWhatsApp.phone")}</dt><dd dir="ltr">{formatWhatsAppPhone(student.phone)}</dd></div>
            <div><dt>{t("adminWhatsApp.status")}</dt><dd><WhatsAppConsentBadge status={student.status} /></dd></div>
            {student.status === "pending" && (
              <div>
                <dt>{t("adminWhatsApp.pendingUntil")}</dt>
                <dd>{formatDate(student.pendingExpiresAt, locale)}</dd>
              </div>
            )}
          </dl>
          {student.status === "pending" && (
            <p className="admin-whatsapp__muted">{t("adminWhatsApp.pendingExplanation")}</p>
          )}
          <h3 className="admin-whatsapp__subtitle">{t("adminWhatsApp.history")}</h3>
          {history.length === 0 ? (
            <p className="admin-whatsapp__muted">{t("adminWhatsApp.noHistory")}</p>
          ) : (
            <ol className="admin-whatsapp__history">
              {history.map((event) => (
                <li key={event._id}>
                  <span className="admin-whatsapp__history-date">{formatDate(event.createdAt, locale)}</span>
                  <span className="admin-whatsapp__history-action">{t(`adminWhatsApp.consentAction.${event.action}`, { defaultValue: event.action })}</span>
                  <span className="admin-whatsapp__muted">
                    {t(`adminWhatsApp.consentSource.${whatsappConsentSourceKey(event.source)}`)}
                    {event.adminName ? ` — ${event.adminName}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </Modal>
  );
}
