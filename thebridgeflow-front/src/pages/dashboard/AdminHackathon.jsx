import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, Download, LoaderCircle, Plus, QrCode, Trophy } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import Modal from "../../components/common/Modal.jsx";
import { hackathonService } from "../../services/hackathon.service.js";
import "./Hackathon.css";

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
const FORM_FIELDS = ["fullName", "phone", "email", "educationLevel", "university", "eventName", "prizeDescription", "prizeAmount"];
const FIELD_LIMITS = {
  fullName: 161,
  phone: 32,
  email: 254,
  educationLevel: 120,
  university: 160,
  eventName: 200,
  prizeDescription: 500,
  prizeAmount: 80,
};

function ParticipantFields({ form, onChange, t }) {
  return FORM_FIELDS.map((field) => (
    <label className="hk-field" key={field}>
      <span>{t(`hackathon.${field}`)}</span>
      <input
        type={field === "email" ? "email" : "text"}
        autoComplete={field === "fullName" ? "name" : field === "email" ? "email" : field === "phone" ? "tel" : "off"}
        maxLength={FIELD_LIMITS[field]}
        value={form[field]}
        onChange={(event) => onChange(field, event.target.value)}
      />
    </label>
  ));
}

export default function AdminHackathon() {
  const { t } = useTranslation();
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [copyState, setCopyState] = useState("");
  const qrRef = useRef(null);
  const publicUrl = `${window.location.origin}/hackathon/register`;

  useEffect(() => {
    let active = true;
    hackathonService.getParticipants()
      .then(({ data }) => {
        if (active) {
          setParticipants(data);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || t("hackathon.loadError"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t]);

  const updateField = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { data } = await hackathonService.addParticipant(form);
      setParticipants((current) => [data.participant, ...current]);
      setDialogOpen(false);
      setForm(EMPTY_FORM);
    } catch (requestError) {
      setError(requestError.response?.data?.message || t("hackathon.saveError"));
    } finally {
      setSaving(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopyState("copied");
    } catch {
      setCopyState("copyError");
    }
    window.setTimeout(() => setCopyState(""), 3000);
  };

  const downloadQr = () => {
    const svg = qrRef.current?.querySelector("svg");
    if (!svg) return;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "hackathon-registration-qr.svg";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <DashboardLayout title={t("hackathon.adminTitle")} subtitle={t("hackathon.adminSubtitle")}>
      <main className="hk-admin-page">
        <section className="hk-share-card">
          <div className="hk-share-card__copy">
            <span className="hk-kicker"><QrCode size={16} aria-hidden="true" />{t("hackathon.shareHeading")}</span>
            <h2>{t("hackathon.shareTitle")}</h2>
            <p>{t("hackathon.shareHelp")}</p>
            <div className="hk-share-link" dir="ltr">
              <span>{publicUrl}</span>
              <button type="button" className="hk-button hk-button--secondary" onClick={copyLink}>
                <Copy size={16} aria-hidden="true" />{t(copyState ? `hackathon.${copyState}` : "hackathon.copyLink")}
              </button>
            </div>
          </div>
          <div className="hk-share-card__qr" ref={qrRef}>
            <QRCodeSVG value={publicUrl} size={150} level="M" title={t("hackathon.qrTitle")} />
            <button type="button" className="hk-button hk-button--secondary" onClick={downloadQr}>
              <Download size={15} aria-hidden="true" />{t("hackathon.downloadQr")}
            </button>
          </div>
        </section>

        <section className="hk-admin-list">
          <header className="hk-admin-list__header">
            <div>
              <span className="hk-kicker"><Trophy size={16} aria-hidden="true" />{t("hackathon.recordsLabel")}</span>
              <h2>{t("hackathon.recordsTitle", { count: participants.length })}</h2>
            </div>
            <button type="button" className="hk-button hk-button--primary" onClick={() => { setError(""); setForm(EMPTY_FORM); setDialogOpen(true); }}>
              <Plus size={17} aria-hidden="true" />{t("hackathon.addParticipant")}
            </button>
          </header>

          {error && !dialogOpen && <p className="hk-alert" role="alert">{error}</p>}
          {loading ? (
            <p className="hk-state" role="status"><LoaderCircle className="hk-spin" size={20} />{t("hackathon.loading")}</p>
          ) : participants.length === 0 ? (
            <p className="hk-state">{t("hackathon.empty")}</p>
          ) : (
            <div className="hk-table-wrap">
              <table className="hk-table">
                <thead><tr>{FORM_FIELDS.map((field) => <th key={field}>{t(`hackathon.${field}`)}</th>)}</tr></thead>
                <tbody>
                  {participants.map((participant) => (
                    <tr key={participant._id}>
                      {FORM_FIELDS.map((field) => <td key={field}>{participant[field] || "—"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {dialogOpen && (
        <Modal title={t("hackathon.addTitle")} onClose={() => !saving && setDialogOpen(false)} maxWidth={680}>
          <form className="hk-admin-form" onSubmit={save}>
            <p>{t("hackathon.optionalHelp")}</p>
            <div className="hk-fields-grid">
              <ParticipantFields form={form} onChange={updateField} t={t} />
            </div>
            {error && <p className="hk-alert" role="alert">{error}</p>}
            <div className="hk-form-actions">
              <button type="button" className="hk-button hk-button--secondary" onClick={() => setDialogOpen(false)} disabled={saving}>{t("common.cancel")}</button>
              <button type="submit" className="hk-button hk-button--primary" disabled={saving}>
                {saving && <LoaderCircle className="hk-spin" size={17} aria-hidden="true" />}{t("hackathon.addParticipant")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </DashboardLayout>
  );
}
