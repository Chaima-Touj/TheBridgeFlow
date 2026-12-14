import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, LoaderCircle, Sparkles, Star, Trophy } from "lucide-react";
import SiteNavbar from "../components/common/SiteNavbar.jsx";
import Modal from "../components/common/Modal.jsx";
import { hackathonService } from "../services/hackathon.service.js";
import { useDocumentMeta, NOINDEX_FOLLOW } from "../hooks/useDocumentMeta.js";
import { BRAND_NAME } from "../constants/brand.js";
import "./dashboard/Hackathon.css";

const EMPTY_FORM = {
  fullName: "",
  phone: "",
  email: "",
  educationLevel: "",
  university: "",
  eventName: "",
  prizeDescription: "",
  prizeAmount: "",
};
const OPTIONAL_FIELDS = ["educationLevel", "university", "eventName", "prizeDescription", "prizeAmount"];

export default function HackathonRegister() {
  const { t } = useTranslation();
  useDocumentMeta({ title: `${t("hackathon.formTitle")} — ${BRAND_NAME}`, description: t("hackathon.formHelp"), robots: NOINDEX_FOLLOW });
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const updateField = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const submit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      await hackathonService.submit(form);
      setSent(true);
      setForm(EMPTY_FORM);
    } catch (requestError) {
      setError(requestError.response?.data?.message || t("hackathon.submitError"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="hk-public-page">
      <SiteNavbar />
      <main className="hk-public-main">
        <section className="hk-form-card">
          <div className="hk-form-card__intro">
            <span className="hk-form-icon"><Trophy size={24} aria-hidden="true" /></span>
            <p className="hk-kicker">{t("hackathon.formKicker")}</p>
            <h1>{t("hackathon.formTitle")}</h1>
            <p>{t("hackathon.formHelp")}</p>
          </div>
          <form className="hk-public-form" onSubmit={submit} autoComplete="on">
            <div className="hk-fields-grid">
              <label className="hk-field">
                <span>{t("hackathon.fullName")} <b aria-hidden="true">*</b></span>
                <input type="text" name="name" autoComplete="name" maxLength={161} required value={form.fullName} onChange={(event) => updateField("fullName", event.target.value)} />
              </label>
              <label className="hk-field">
                <span>{t("hackathon.phone")} <b aria-hidden="true">*</b></span>
                <input type="tel" name="tel" autoComplete="tel" inputMode="tel" maxLength={32} required value={form.phone} onChange={(event) => updateField("phone", event.target.value)} />
              </label>
              <label className="hk-field">
                <span>{t("hackathon.email")} <b aria-hidden="true">*</b></span>
                <input type="email" name="email" autoComplete="email" maxLength={254} required value={form.email} onChange={(event) => updateField("email", event.target.value)} />
              </label>
              {OPTIONAL_FIELDS.map((field) => (
                <label className={`hk-field${field === "prizeDescription" ? " hk-field--wide" : ""}`} key={field}>
                  <span>{t(`hackathon.${field}`)} <small>{t("hackathon.optional")}</small></span>
                  <input
                    type="text"
                    name={field}
                    autoComplete={field === "university" ? "organization" : "off"}
                    maxLength={field === "prizeDescription" ? 500 : field === "prizeAmount" ? 80 : 200}
                    value={form[field]}
                    onChange={(event) => updateField(field, event.target.value)}
                  />
                </label>
              ))}
            </div>
            {error && <p className="hk-alert" role="alert">{error}</p>}
            <button type="submit" className="hk-button hk-button--primary hk-submit" disabled={submitting}>
              {submitting ? <LoaderCircle className="hk-spin" size={18} aria-hidden="true" /> : <Trophy size={18} aria-hidden="true" />}
              {submitting ? t("hackathon.sending") : t("hackathon.send")}
            </button>
          </form>
        </section>
      </main>

      {sent && (
        <Modal
          title={t("hackathon.thanksTitle")}
          onClose={() => setSent(false)}
          maxWidth={480}
          className="hk-success-modal"
          overlayClassName="hk-success-overlay"
          footer={<button type="button" className="hk-button hk-button--primary" onClick={() => setSent(false)}>{t("hackathon.close")}</button>}
        >
          <div className="hk-success-content" role="status">
            <div className="hk-celebration" aria-hidden="true">
              <span className="hk-celebration__glow" />
              <span className="hk-celebration__star hk-celebration__star--one"><Star size={22} fill="currentColor" /></span>
              <span className="hk-celebration__star hk-celebration__star--two"><Sparkles size={25} /></span>
              <span className="hk-celebration__check"><CheckCircle2 size={42} /></span>
            </div>
            <h3>{t("hackathon.thanksTitle")}</h3>
            <p>{t("hackathon.thanksMessage")}</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
