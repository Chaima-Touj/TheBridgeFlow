import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiAlertCircle, FiCheckCircle, FiKey } from "react-icons/fi";
import LangFlags from "../../components/common/LangFlags.jsx";
import BrandName from "../../components/common/BrandName.jsx";
import api from "../../services/api.js";
import { useRecaptchaCheckbox } from "../../hooks/useRecaptchaCheckbox.jsx";
import { useDocumentMeta, NOINDEX_FOLLOW } from "../../hooks/useDocumentMeta.js";
import { BRAND_NAME } from "../../constants/brand.js";
import "./VerifyEmail.css";

export default function ForgotPassword() {
  const { t } = useTranslation();
  // Page de compte : utile aux visiteurs, sans intérêt dans les résultats de recherche.
  useDocumentMeta({ title: `${t("forgotPassword.title")} — ${BRAND_NAME}`, robots: NOINDEX_FOLLOW });

  const [email, setEmail]     = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");
  const [success, setSuccess] = useState(false);
  const captcha = useRecaptchaCheckbox();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!email) {
      setError(t("forgotPassword.errorRequired"));
      return;
    }
    if (captcha.missing) {
      setError(t("captcha.required"));
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/forgot-password", { email }, captcha.requestConfig);
      setSuccess(true);
    } catch (err) {
      setError(err.response?.data?.message || t("forgotPassword.errorDefault"));
    } finally {
      setLoading(false);
      captcha.reset();
    }
  };

  return (
    <div className="verify-page">
      <div className="verify-card">
        <div style={{ display:"flex", justifyContent:"flex-end", marginBottom:"0.5rem" }}>
          <LangFlags/>
        </div>

        <Link to="/" className="verify-logo">
          <img src="/favicon.png" alt="Logo" className="verify-logo__icon" />
          <BrandName accentClassName="verify-logo__accent" />
        </Link>

        <div className="verify-icon"><FiKey aria-hidden="true" /></div>

        <h1 className="verify-title">{t("forgotPassword.title")}</h1>
        <p className="verify-desc">{t("forgotPassword.desc")}</p>

        {error && <div className="verify-alert verify-alert--error"><FiAlertCircle aria-hidden="true" /> {error}</div>}
        {success && (
          <div className="verify-alert verify-alert--success"><FiCheckCircle aria-hidden="true" /> {t("forgotPassword.successMessage")}</div>
        )}

        {!success && (
          <form onSubmit={handleSubmit} noValidate>
            <input
              type="email"
              className="verify-input"
              style={{ width: "100%", height: "48px", fontSize: "0.95rem", fontFamily: "inherit", fontWeight: 500, marginBottom: "1.25rem", textAlign: "left", padding: "0 1rem" }}
              placeholder={t("forgotPassword.emailPh")}
              value={email}
              onChange={e => setEmail(e.target.value)}
              disabled={loading}
              required
              autoFocus
            />

            {captcha.widget}

            <button type="submit" className="btn btn-primary verify-btn" disabled={loading}>
              {loading ? t("forgotPassword.sending") : t("forgotPassword.submitBtn")}
            </button>
          </form>
        )}

        <Link to="/login" className="verify-back">
          {t("forgotPassword.backToLogin")}
        </Link>
      </div>
    </div>
  );
}
