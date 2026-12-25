import { useEffect, useId, useState } from "react";
import { FiInfo, FiLink, FiSearch, FiXCircle } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import Modal from "../../../components/common/Modal.jsx";
import { whatsappService } from "../../../services/whatsapp.service.js";
import { formatWhatsAppPhone } from "../../../utils/whatsappDisplay.js";

const SEARCH_DELAY_MS = 300;
const MIN_QUERY = 2;
const isolate = (text) => `\u2068${text}\u2069`;

/**
 * Lier un numéro (souvent inconnu) à un étudiant existant. Le numéro du profil
 * de l'étudiant ne change pas : les actualités restent envoyées à ce numéro-là.
 */
export default function LinkStudentDialog({ phone, onClose, onLinked }) {
  const { t } = useTranslation();
  const groupName = useId();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState({ key: "", students: [], error: "" });
  const [selected, setSelected] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const searching = query.length >= MIN_QUERY && results.key !== query;
  const shown = query.length >= MIN_QUERY && results.key === query ? results : { students: [], error: "" };

  useEffect(() => {
    const value = search.trim();
    if (value === query) return undefined;
    const timer = setTimeout(() => setQuery(value), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search, query]);

  useEffect(() => {
    if (query.length < MIN_QUERY) return undefined;
    let active = true;
    whatsappService.searchStudents(query)
      .then(({ data }) => {
        if (active) setResults({ key: query, students: Array.isArray(data?.students) ? data.students : [], error: "" });
      })
      .catch(() => {
        if (active) setResults({ key: query, students: [], error: t("adminWhatsApp.inbox.link.searchError") });
      });
    return () => { active = false; };
  }, [query, t]);

  const submit = () => {
    if (!selected || saving) return;
    setSaving(true);
    setError("");
    whatsappService.linkConversation(phone, selected._id)
      .then(({ data }) => onLinked(data?.conversation || null))
      .catch((requestError) => {
        setError(requestError?.response?.status === 404
          ? t("adminWhatsApp.inbox.link.notFound")
          : requestError?.response?.data?.message || t("adminWhatsApp.inbox.link.error"));
        setSaving(false);
      });
  };

  return (
    <Modal
      title={t("adminWhatsApp.inbox.link.title", { phone: isolate(formatWhatsAppPhone(phone)) })}
      titleIcon={<FiLink aria-hidden="true" />}
      onClose={saving ? () => {} : onClose}
      maxWidth={520}
      className="admin-whatsapp__modal"
      footer={(
        <>
          <button type="button" className="wai-btn" onClick={onClose} disabled={saving}>{t("adminWhatsApp.cancel")}</button>
          <button type="button" className="wai-btn wai-btn--primary" onClick={submit} disabled={!selected || saving}>
            <FiLink aria-hidden="true" />
            {saving ? t("adminWhatsApp.inbox.link.saving") : t("adminWhatsApp.inbox.link.confirm")}
          </button>
        </>
      )}
    >
      <div className="wai-link-dialog">
        <p className="wai-note"><FiInfo aria-hidden="true" />{t("adminWhatsApp.inbox.link.explanation")}</p>
        <label className="wai-search wai-search--dialog">
          <FiSearch aria-hidden="true" />
          <span className="sr-only">{t("adminWhatsApp.inbox.link.searchLabel")}</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("adminWhatsApp.inbox.link.searchPlaceholder")}
            maxLength={100}
            disabled={saving}
          />
        </label>
        {query.length < MIN_QUERY && <p className="wai-muted">{t("adminWhatsApp.inbox.link.minChars")}</p>}
        {searching && <p className="wai-muted" role="status">{t("adminWhatsApp.inbox.link.searching")}</p>}
        {!searching && shown.error && <p className="wai-tpl__error" role="alert">{shown.error}</p>}
        {!searching && query.length >= MIN_QUERY && !shown.error && shown.students.length === 0 && (
          <p className="wai-muted" role="status">{t("adminWhatsApp.inbox.link.noResults")}</p>
        )}
        {!searching && shown.students.length > 0 && (
          <fieldset className="wai-link-results">
            <legend className="sr-only">{t("adminWhatsApp.inbox.link.resultsLabel")}</legend>
            {shown.students.map((student) => (
              <label key={student._id} className={`wai-link-result${selected?._id === student._id ? " wai-link-result--active" : ""}`}>
                <input
                  type="radio"
                  name={groupName}
                  checked={selected?._id === student._id}
                  onChange={() => setSelected(student)}
                  disabled={saving}
                />
                <span>
                  <strong dir="auto">{student.name || "—"}</strong>
                  <small>
                    {student.email && <span dir="ltr">{student.email}</span>}
                    {student.email && student.phone && " · "}
                    {student.phone && <span dir="ltr">{formatWhatsAppPhone(student.phone)}</span>}
                  </small>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {selected && !shown.students.some((student) => student._id === selected._id) && (
          <p className="wai-muted">{t("adminWhatsApp.inbox.link.selected", { name: isolate(selected.name || "—") })}</p>
        )}
        {error && <p className="wai-tpl__error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

/** Confirmation avant de délier (le profil de l'étudiant n'est pas modifié). */
export function UnlinkDialog({ phone, studentName, onClose, onUnlinked }) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = () => {
    setSaving(true);
    setError("");
    whatsappService.unlinkConversation(phone)
      .then(({ data }) => onUnlinked(data?.conversation || null))
      .catch((requestError) => {
        setError(requestError?.response?.data?.message || t("adminWhatsApp.inbox.unlink.error"));
        setSaving(false);
      });
  };

  return (
    <Modal
      title={t("adminWhatsApp.inbox.unlink.title")}
      titleIcon={<FiXCircle aria-hidden="true" />}
      onClose={saving ? () => {} : onClose}
      maxWidth={460}
      className="admin-whatsapp__modal"
      footer={(
        <>
          <button type="button" className="wai-btn" onClick={onClose} disabled={saving}>{t("adminWhatsApp.cancel")}</button>
          <button type="button" className="wai-btn wai-btn--danger" onClick={submit} disabled={saving}>
            {saving ? t("adminWhatsApp.inbox.unlink.saving") : t("adminWhatsApp.inbox.unlink.confirm")}
          </button>
        </>
      )}
    >
      <div className="wai-link-dialog">
        <p>{t("adminWhatsApp.inbox.unlink.text", { name: isolate(studentName || "—"), phone: isolate(formatWhatsAppPhone(phone)) })}</p>
        {error && <p className="wai-tpl__error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
