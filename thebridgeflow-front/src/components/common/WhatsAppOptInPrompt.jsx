import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiMessageCircle } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext.jsx";
import { profileService } from "../../services/profile.service.js";
import { normalizeTunisianPhone } from "../../utils/tunisianPhone.js";
import Modal from "./Modal.jsx";
import "./WhatsAppOptInPrompt.css";

// Même règle que le serveur : numéro mobile tunisien (préfixe 2, 3, 4, 5 ou 9),
// quel que soit le format enregistré.
function validPhone(phone) {
  return normalizeTunisianPhone(String(phone || "")) || null;
}

export default function WhatsAppOptInPrompt({ user }) {
  const { t } = useTranslation();
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const normalizedPhone = validPhone(user?.phone);
  const phoneIsValid = Boolean(normalizedPhone);

  const activateWhatsApp = async () => {
    if (!consentChecked || !phoneIsValid || saving) return;

    setSaving(true);
    setError("");
    try {
      await profileService.updateProfile({
        whatsappOptIn: true,
        // Ancien format enregistré : réécrit au format standard (+216 XX XXX XXX).
        ...(normalizedPhone !== user?.phone ? { phone: normalizedPhone } : {}),
      });
      const refreshedUser = await refreshUser();
      if (!refreshedUser?.whatsappOptIn) {
        throw new Error(t("whatsappOptInPrompt.saveError"));
      }
    } catch (saveError) {
      setError(
        saveError?.response?.data?.message
          || saveError?.message
          || t("whatsappOptInPrompt.saveError")
      );
    } finally {
      setSaving(false);
    }
  };

  const goToPhoneSettings = () => {
    setDismissed(true);
    navigate("/dashboard/student/settings");
  };

  if (
    dismissed
    || user?.role !== "étudiant"
    || user?.whatsappOptIn === true
    || user?.whatsappOptOutAt
  ) {
    return null;
  }

  return (
    <Modal
      title={t("whatsappOptInPrompt.title")}
      titleIcon={<FiMessageCircle className="wa-optin-icon" aria-hidden="true" />}
      onClose={() => setDismissed(true)}
      maxWidth={500}
      className="wa-optin-modal"
      footer={(
        <div className="wa-optin-actions">
          <button
            type="button"
            className="wa-optin-later"
            onClick={() => setDismissed(true)}
            disabled={saving}
          >
            {t("whatsappOptInPrompt.notNow")}
          </button>
          {phoneIsValid && (
            <button
              type="button"
              className="wa-optin-activate"
              onClick={activateWhatsApp}
              disabled={!consentChecked || saving}
            >
              {saving ? t("whatsappOptInPrompt.saving") : t("whatsappOptInPrompt.activate")}
            </button>
          )}
        </div>
      )}
    >
      <div className="wa-optin-content">
        <p>{t("whatsappOptInPrompt.description")}</p>

        {phoneIsValid ? (
          <label className="wa-optin-consent">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(event) => setConsentChecked(event.target.checked)}
            />
            <span>
              <strong>{t("settings.compte.whatsappAnnouncements")}</strong>
              <small>{t("settings.compte.whatsappAnnouncementsHelp")}</small>
            </span>
          </label>
        ) : (
          <div className="wa-optin-phone-required">
            <p>{t("whatsappOptInPrompt.missingPhone")}</p>
            <button type="button" className="wa-optin-add-phone" onClick={goToPhoneSettings}>
              {t("whatsappOptInPrompt.addPhone")}
            </button>
          </div>
        )}

        {error && <p className="wa-optin-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
