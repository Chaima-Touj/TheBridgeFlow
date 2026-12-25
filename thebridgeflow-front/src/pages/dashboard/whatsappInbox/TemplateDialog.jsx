import { useEffect, useId, useRef, useState } from "react";
import { FiAlertTriangle, FiFileText, FiInfo, FiRefreshCw, FiSend } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import Modal from "../../../components/common/Modal.jsx";
import { whatsappService } from "../../../services/whatsapp.service.js";
import { formatLocalTime } from "../../../utils/dateLocale.js";
import { formatWhatsAppPhone } from "../../../utils/whatsappDisplay.js";
import {
  TEMPLATE_BODY_MAX,
  TEMPLATE_VARIABLE_MAX,
  cleanTemplateValue,
  initialTemplateValues,
  newClientId,
  renderTemplate,
  templateKey,
  templateSendError,
  templateValidation,
  variableToken,
} from "./inboxUtils.js";

// Isole un nom ou un numéro dans une phrase traduite (arabe : « +216 » reste devant les chiffres).
const isolate = (text) => `\u2068${text}\u2069`;
const SAFE_URL = /^https?:\/\//i;

function TemplatePreview({ template, values }) {
  const { t } = useTranslation();
  const rendered = renderTemplate(template, values);
  if (!rendered) return null;
  return (
    <div className="wai-tpl-preview" aria-label={t("adminWhatsApp.inbox.templates.preview")} role="group">
      <div className="wai-msg wai-msg--out wai-msg--first wai-msg--last">
        <div className="wai-bubble wai-bubble--card">
          <div className="wai-bubble__label">
            <FiFileText aria-hidden="true" />
            {t("adminWhatsApp.inbox.kind.template", { name: template.name })}
          </div>
          {rendered.header && <div className="wai-bubble__text wai-bubble__header" dir="auto">{rendered.header}</div>}
          <div className="wai-bubble__text" dir="auto">{rendered.body}</div>
          {rendered.footer && <div className="wai-bubble__footer-text" dir="auto">{rendered.footer}</div>}
          <div className="wai-bubble__foot"><span>{t("adminWhatsApp.inbox.templates.previewTag")}</span></div>
          {rendered.buttons.length > 0 && (
            <div className="wai-bubble__buttons">
              {rendered.buttons.map((button, index) => (
                <span key={`${button.type}:${index}`} title={button.type === "url" && SAFE_URL.test(button.url) ? button.url : undefined}>
                  {button.text}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Modèles ignorés (catégorie ou statut réels renvoyés par Meta). */
function IgnoredTemplates({ ignored }) {
  const { t } = useTranslation();
  if (!ignored?.length) return null;
  return (
    <ul className="wai-tpl-ignored">
      {ignored.map((template) => (
        <li key={`${template.name}|${template.language}`}>
          <strong dir="ltr">{template.name}</strong>
          {template.language && <span dir="ltr"> ({template.language})</span>}
          <span className="wai-tpl-ignored__meta">
            {t("adminWhatsApp.inbox.templates.ignoredMeta", {
              status: template.status || "—",
              category: template.category || "—",
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}

function variableLabel(t, template, variable, prefilled) {
  const token = variableToken(template, variable);
  const placeholder = token ? `{{${token}}}` : variable.key;
  let part = t("adminWhatsApp.inbox.templates.component.body");
  if (variable.component === "header") part = t("adminWhatsApp.inbox.templates.component.header");
  if (variable.component === "button") {
    const index = Number.isInteger(variable.buttonIndex) ? variable.buttonIndex : 0;
    part = t("adminWhatsApp.inbox.templates.component.button", { text: template.buttons?.[index]?.text || "" });
  }
  const hint = prefilled ? ` — ${t("adminWhatsApp.inbox.templates.firstNameHint")}` : "";
  return `${placeholder} · ${part}${hint}`;
}

/**
 * « Envoyer un modèle » : uniquement les modèles APPROVED + UTILITY renvoyés
 * par le serveur, avec leurs variables et un aperçu. Sans modèle éligible :
 * message clair + statut / catégorie réels des autres modèles.
 */
export default function TemplateDialog({ phone, conversation, onClose, onSent }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage || i18n.language;
  const formId = useId();
  const [request, setRequest] = useState({ token: 0, refresh: false });
  const [state, setState] = useState({ token: -1, data: null, error: "" });
  const loading = state.token !== request.token;
  const [selectedKey, setSelectedKey] = useState("");
  const [valuesByTemplate, setValuesByTemplate] = useState({});
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(null);
  const [attempted, setAttempted] = useState(false);
  // Même clientId tant que l'envoi n'a pas reçu de réponse définitive : un
  // nouvel essai après une coupure réseau n'envoie jamais deux fois.
  const clientIdRef = useRef(null);

  const studentName = conversation?.student?.name || "";
  const recipient = studentName || formatWhatsAppPhone(phone);

  useEffect(() => {
    let active = true;
    whatsappService.getTemplates({ refresh: request.refresh })
      .then(({ data }) => { if (active) setState({ token: request.token, data: data || {}, error: "" }); })
      .catch((error) => {
        if (!active) return;
        const code = error?.response?.data?.code;
        setState({ token: request.token, data: null, error: code === "TEMPLATES_UNAVAILABLE" ? "unavailable" : "load" });
      });
    return () => { active = false; };
  }, [request]);

  const reload = () => setRequest((current) => ({ token: current.token + 1, refresh: true }));

  const templates = Array.isArray(state.data?.templates) ? state.data.templates : [];
  const ignored = Array.isArray(state.data?.ignored) ? state.data.ignored : [];
  const supported = templates.filter((template) => template.supported !== false);
  const selected = supported.find((template) => templateKey(template) === selectedKey) || supported[0] || null;
  const selectedId = selected ? templateKey(selected) : "";
  const values = selected ? (valuesByTemplate[selectedId] ?? initialTemplateValues(selected, studentName)) : {};
  const validation = templateValidation(selected, values);
  const prefilledKey = selected ? Object.keys(initialTemplateValues(selected, studentName))[0] : null;
  const serverMissing = new Set(sendError?.missing || []);
  // Échec sans réponse définitive (coupure, erreur serveur) : le message est
  // peut-être parti. Modèle et variables restent figés pour que « Envoyer »
  // réessaie avec le même clientId (jamais de doublon).
  const locked = Boolean(sendError && !sendError.definitive);

  const resetAttempt = () => {
    clientIdRef.current = null;
    setSendError(null);
  };

  const choose = (template) => {
    if (locked) return;
    setSelectedKey(templateKey(template));
    setAttempted(false);
    resetAttempt();
  };

  const updateValue = (key, value) => {
    if (locked) return;
    setValuesByTemplate((current) => ({
      ...current,
      [selectedId]: { ...(current[selectedId] ?? initialTemplateValues(selected, studentName)), [key]: value },
    }));
    resetAttempt();
  };

  const submit = (event) => {
    event?.preventDefault();
    setAttempted(true);
    if (!selected || !validation.valid || sending) return;
    if (!clientIdRef.current) clientIdRef.current = newClientId();
    const variables = Object.fromEntries((selected.variables || []).map((variable) => [variable.key, cleanTemplateValue(values[variable.key])]));
    setSending(true);
    setSendError(null);
    whatsappService.sendConversationTemplate(phone, {
      name: selected.name,
      language: selected.language,
      variables,
      clientId: clientIdRef.current,
    })
      .then(({ data }) => {
        clientIdRef.current = null;
        onSent(data?.message || null);
      })
      .catch((error) => {
        const failure = templateSendError(error);
        if (failure.definitive) clientIdRef.current = null;
        setSendError(failure);
        setSending(false);
      });
  };

  const errorText = sendError
    ? t(`adminWhatsApp.inbox.templates.errors.${sendError.key}`, {
      date: sendError.values?.date ? formatLocalTime(sendError.values.date, language, { dateStyle: "short", timeStyle: "short" }) : "—",
    })
    : "";

  const showForm = !loading && !state.error && state.data?.configured !== false && supported.length > 0;

  return (
    <Modal
      title={t("adminWhatsApp.inbox.templates.title", { name: isolate(recipient) })}
      titleIcon={<FiFileText aria-hidden="true" />}
      onClose={sending ? () => {} : onClose}
      maxWidth={showForm ? 800 : 560}
      className="admin-whatsapp__modal wai-tpl-modal"
      footer={(
        <div className="wai-tpl-footer">
          {showForm && <span className="wai-tpl-footer__note">{t("adminWhatsApp.inbox.templates.paidNote")}</span>}
          <span className="wai-tpl-footer__actions">
            <button type="button" className="wai-btn" onClick={onClose} disabled={sending}>
              {t("adminWhatsApp.cancel")}
            </button>
            {showForm && (
              <button type="submit" form={formId} className="wai-btn wai-btn--primary" disabled={sending || (attempted && !validation.valid)}>
                <FiSend aria-hidden="true" />
                {sending ? t("adminWhatsApp.inbox.templates.sending") : t("adminWhatsApp.inbox.templates.send")}
              </button>
            )}
          </span>
        </div>
      )}
    >
      {loading && (
        <div className="wai-tpl-loading" aria-busy="true">
          <div className="sd-skeleton" style={{ height: 56 }} />
          <div className="sd-skeleton" style={{ height: 56 }} />
          <span className="sr-only">{t("adminWhatsApp.inbox.templates.loading")}</span>
        </div>
      )}

      {!loading && state.error && (
        <div className="wai-tpl-state" role="alert">
          <p className="wai-tpl-state__title"><FiAlertTriangle aria-hidden="true" />{t(`adminWhatsApp.inbox.templates.${state.error === "unavailable" ? "unavailable" : "loadError"}`)}</p>
          <button type="button" className="wai-btn" onClick={reload}>
            <FiRefreshCw aria-hidden="true" /> {t("adminWhatsApp.inbox.retry")}
          </button>
        </div>
      )}

      {!loading && !state.error && state.data?.configured === false && (
        <div className="wai-tpl-state" role="status">
          <p className="wai-tpl-state__title"><FiInfo aria-hidden="true" />{t("adminWhatsApp.inbox.templates.notConfigured")}</p>
        </div>
      )}

      {!loading && !state.error && state.data?.configured !== false && supported.length === 0 && (
        <div className="wai-tpl-state" role="status">
          <p className="wai-tpl-state__title"><FiAlertTriangle aria-hidden="true" />{t("adminWhatsApp.inbox.templates.noneTitle")}</p>
          <p className="wai-tpl-state__text">{t("adminWhatsApp.inbox.templates.noneText")}</p>
          {templates.length > 0 && (
            <>
              <p className="wai-tpl-state__subtitle">{t("adminWhatsApp.inbox.templates.unsupportedTitle")}</p>
              <ul className="wai-tpl-ignored">
                {templates.map((template) => (
                  <li key={templateKey(template)}>
                    <strong dir="ltr">{template.name}</strong>
                    {template.language && <span dir="ltr"> ({template.language})</span>}
                    <span className="wai-tpl-ignored__meta">{template.unsupportedReason || "—"}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {ignored.length > 0 && (
            <>
              <p className="wai-tpl-state__subtitle">{t("adminWhatsApp.inbox.templates.ignoredTitle")}</p>
              <IgnoredTemplates ignored={ignored} />
            </>
          )}
          <button type="button" className="wai-btn" onClick={reload}>
            <FiRefreshCw aria-hidden="true" /> {t("adminWhatsApp.inbox.templates.refresh")}
          </button>
        </div>
      )}

      {showForm && selected && (
        <form id={formId} className="wai-tpl" onSubmit={submit} noValidate>
          <fieldset className="wai-tpl__list">
            <legend className="sr-only">{t("adminWhatsApp.inbox.templates.chooseLabel")}</legend>
            {templates.map((template) => {
              const id = templateKey(template);
              const disabled = template.supported === false;
              const count = (template.variables || []).length;
              return (
                <label
                  key={id}
                  className={`wai-tpl-item${id === selectedId ? " wai-tpl-item--active" : ""}${disabled ? " wai-tpl-item--disabled" : ""}`}
                >
                  <input
                    type="radio"
                    name={`${formId}-template`}
                    checked={id === selectedId}
                    disabled={disabled || sending || locked}
                    onChange={() => choose(template)}
                  />
                  <span className="wai-tpl-item__body">
                    <strong dir="ltr">{template.name}</strong>
                    <small>
                      {t("adminWhatsApp.inbox.templates.itemMeta", {
                        category: template.category === "UTILITY" ? "Utility" : template.category || "—",
                        language: template.language || "—",
                        count,
                      })}
                    </small>
                    {disabled && <small className="wai-tpl-item__reason">{template.unsupportedReason || t("adminWhatsApp.inbox.templates.unsupported")}</small>}
                  </span>
                </label>
              );
            })}
            {ignored.length > 0 && (
              <details className="wai-tpl__ignored">
                <summary>{t("adminWhatsApp.inbox.templates.ignoredSummary", { count: ignored.length })}</summary>
                <IgnoredTemplates ignored={ignored} />
              </details>
            )}
          </fieldset>

          <div className="wai-tpl__form">
            {(selected.variables || []).length === 0 && (
              <p className="wai-tpl__hint">{t("adminWhatsApp.inbox.templates.noVariables")}</p>
            )}
            {(selected.variables || []).map((variable) => {
              const missing = (attempted && validation.missing.includes(variable.key)) || serverMissing.has(variable.key);
              const tooLong = validation.tooLong.includes(variable.key);
              const inputId = `${formId}-${variable.key}`;
              const errorId = `${inputId}-error`;
              return (
                <div key={variable.key} className="wai-tpl__field">
                  <label htmlFor={inputId}>{variableLabel(t, selected, variable, variable.key === prefilledKey)}</label>
                  <input
                    id={inputId}
                    type="text"
                    className="input"
                    value={values[variable.key] ?? ""}
                    placeholder={variable.example || ""}
                    maxLength={TEMPLATE_VARIABLE_MAX + 50}
                    onChange={(event) => updateValue(variable.key, event.target.value)}
                    aria-invalid={missing || tooLong || undefined}
                    aria-describedby={missing || tooLong ? errorId : undefined}
                    disabled={sending || locked}
                    dir="auto"
                  />
                  {(missing || tooLong) && (
                    <span id={errorId} className="wai-tpl__error">
                      {missing ? t("adminWhatsApp.inbox.templates.required") : t("adminWhatsApp.inbox.templates.variableTooLong", { max: TEMPLATE_VARIABLE_MAX })}
                    </span>
                  )}
                </div>
              );
            })}
            <p className="wai-tpl__hint">{t("adminWhatsApp.inbox.templates.singleLine")}</p>
            <TemplatePreview template={selected} values={values} />
            {validation.bodyTooLong && (
              <p className="wai-tpl__error" role="alert">{t("adminWhatsApp.inbox.templates.bodyTooLong", { max: TEMPLATE_BODY_MAX })}</p>
            )}
            {errorText && <p className="wai-tpl__error" role="alert">{errorText}</p>}
            {locked && <p className="wai-tpl__hint">{t("adminWhatsApp.inbox.templates.lockedHint")}</p>}
          </div>
        </form>
      )}
    </Modal>
  );
}
