import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LoaderCircle, UserPlus, UserRoundCog } from "lucide-react";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import { adminService } from "../../services/admin.service.js";
import "./Hackathon.css";

const EMPTY_FORM = { name: "", email: "", password: "" };

export default function AdminPfeStaff() {
  const { t } = useTranslation();
  const [staff, setStaff] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [createdMessage, setCreatedMessage] = useState("");

  useEffect(() => {
    let active = true;
    adminService.getPfePackStaff()
      .then(({ data }) => {
        if (active) {
          setStaff(data);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || t("pfeStaff.loadError"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t]);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setCreatedMessage("");
    try {
      const { data } = await adminService.createPfePackStaff(form);
      setStaff((current) => [data.staff, ...current]);
      setCreatedMessage(t("pfeStaff.created"));
      setForm(EMPTY_FORM);
    } catch (requestError) {
      setError(requestError.response?.data?.message || t("pfeStaff.createError"));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (member) => {
    setBusyId(member._id);
    setError("");
    try {
      const { data } = await adminService.updatePfePackStaffStatus(member._id, !member.isActive);
      setStaff((current) => current.map((item) => item._id === member._id ? data.staff : item));
    } catch (requestError) {
      setError(requestError.response?.data?.message || t("pfeStaff.updateError"));
    } finally {
      setBusyId("");
    }
  };

  return (
    <DashboardLayout title={t("pfeStaff.title")} subtitle={t("pfeStaff.subtitle")}>
      <main className="hk-admin-page">
        <section className="hk-admin-list">
          <header className="hk-admin-list__header">
            <div>
              <span className="hk-kicker"><UserRoundCog size={16} aria-hidden="true" />{t("pfeStaff.accountsLabel")}</span>
              <h2>{t("pfeStaff.createTitle")}</h2>
            </div>
          </header>
          <form className="hk-admin-form hk-staff-form" onSubmit={submit}>
            <p>{t("pfeStaff.createHelp")}</p>
            <div className="hk-fields-grid">
              <label className="hk-field">
                <span>{t("pfeStaff.name")}</span>
                <input type="text" autoComplete="name" maxLength={120} required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
              </label>
              <label className="hk-field">
                <span>{t("pfeStaff.email")}</span>
                <input type="email" autoComplete="email" maxLength={254} required value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} />
              </label>
              <label className="hk-field hk-field--wide">
                <span>{t("pfeStaff.password")}</span>
                <input type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} />
                <small>{t("pfeStaff.passwordHelp")}</small>
              </label>
            </div>
            {error && <p className="hk-alert" role="alert">{error}</p>}
            {createdMessage && <p className="hk-success-message" role="status">{createdMessage}</p>}
            <div className="hk-form-actions">
              <button type="submit" className="hk-button hk-button--primary" disabled={saving}>
                {saving ? <LoaderCircle className="hk-spin" size={17} aria-hidden="true" /> : <UserPlus size={17} aria-hidden="true" />}
                {t("pfeStaff.createButton")}
              </button>
            </div>
          </form>
        </section>

        <section className="hk-admin-list">
          <header className="hk-admin-list__header">
            <div>
              <span className="hk-kicker"><UserRoundCog size={16} aria-hidden="true" />{t("pfeStaff.accountsLabel")}</span>
              <h2>{t("pfeStaff.listTitle", { count: staff.length })}</h2>
            </div>
          </header>
          {loading ? (
            <p className="hk-state" role="status"><LoaderCircle className="hk-spin" size={20} />{t("pfeStaff.loading")}</p>
          ) : !staff.length ? (
            <p className="hk-state">{t("pfeStaff.empty")}</p>
          ) : (
            <div className="hk-table-wrap">
              <table className="hk-table">
                <thead><tr>
                  <th>{t("pfeStaff.name")}</th>
                  <th>{t("pfeStaff.email")}</th>
                  <th>{t("pfeStaff.lastLogin")}</th>
                  <th>{t("pfeStaff.accountStatus")}</th>
                  <th>{t("pfeStaff.actions")}</th>
                </tr></thead>
                <tbody>{staff.map((member) => (
                  <tr key={member._id}>
                    <td>{member.name}</td>
                    <td dir="ltr">{member.email}</td>
                    <td>{member.lastLoginAt ? new Date(member.lastLoginAt).toLocaleString() : "—"}</td>
                    <td>{t(member.isActive ? "pfeStaff.active" : "pfeStaff.disabled")}</td>
                    <td>
                      <button type="button" className="hk-button hk-button--secondary" onClick={() => toggleActive(member)} disabled={busyId === member._id}>
                        {busyId === member._id && <LoaderCircle className="hk-spin" size={15} aria-hidden="true" />}
                        {t(member.isActive ? "pfeStaff.disable" : "pfeStaff.enable")}
                      </button>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </DashboardLayout>
  );
}
