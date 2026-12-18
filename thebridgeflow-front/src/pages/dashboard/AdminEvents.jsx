import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FiCalendar, FiCheck, FiCopy, FiDownload, FiPlus, FiX } from "react-icons/fi";
import { QRCodeSVG } from "qrcode.react";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import Modal from "../../components/common/Modal.jsx";
import DestructiveActionModal from "../../components/common/DestructiveActionModal.jsx";
import AdminRowActions from "../../components/common/AdminRowActions.jsx";
import WhatsAppRecipientsModal from "../../components/common/WhatsAppRecipientsModal.jsx";
import { eventsService } from "../../services/events.service.js";
import { getEventRegistrationPath } from "../../utils/eventRegistrationLink.js";
import { formationsService } from "../../services/formations.service.js";
import { buildEventParticipantEmailsPdf } from "../../utils/exportEventParticipantEmails.js";
import { buildEventDuplicateDraft } from "../../utils/eventDuplication.js";
import { resolveDriveThumbnailProxyUrl, resolveDriveUrl } from "../../constants/videoUrls.js";
import "./StudentDashboard.css";
import "./AdminFormations.css";
import "../Events.css";

const emptyForm = {
  title: "", description: "", image: "", category: "", startsAt: "", endsAt: "",
  timezone: "Africa/Tunis", mode: "onsite", location: "", meetingUrl: "", sessionUrl: "",
  capacity: "", registrationRequired: true, status: "draft",
};

/* Suggestions de catégorie : la valeur enregistrée reste celle d'origine
   (affichée telle quelle sur le site) ; le libellé traduit (labelKey) n'est
   qu'une aide dans la liste. Les noms de filières techniques restent tels quels. */
const categorySuggestions = [
  { value: "Workshop", labelKey: "events.categorySuggestions.workshop" },
  { value: "Conférence", labelKey: "events.categorySuggestions.conference" },
  { value: "Séminaire", labelKey: "events.categorySuggestions.seminar" },
  { value: "Webinaire", labelKey: "events.categorySuggestions.webinar" },
  { value: "Hackathon", labelKey: "events.categorySuggestions.hackathon" },
  { value: "Networking", labelKey: "events.categorySuggestions.networking" },
  { value: "Cérémonie", labelKey: "events.categorySuggestions.ceremony" },
  { value: "Journée portes ouvertes", labelKey: "events.categorySuggestions.openDay" },
  { value: "Recrutement", labelKey: "events.categorySuggestions.recruitment" },
  { value: "Orientation", labelKey: "events.categorySuggestions.orientation" },
  { value: "Autre", labelKey: "events.categorySuggestions.other" },
  { value: "Artificial Intelligence" },
  { value: "Cybersecurity" },
  { value: "IoT & Systèmes Embarqués", labelKey: "events.categorySuggestions.iot" },
  { value: "Web Full Stack MERN" },
  { value: "Business Intelligence" },
  { value: "Digital Marketing" },
];

function localDateValue(value) {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function isHttpUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function isSafeHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function EventImagePreview({ src, alt, t }) {
  const [imageError, setImageError] = useState(false);
  if (!isHttpUrl(src)) return null;

  return (
    <div className="ev-image-preview" aria-live="polite">
      {!imageError
        ? <img src={resolveDriveThumbnailProxyUrl(src) || resolveDriveUrl(src, "image")} alt={alt} onError={() => setImageError(true)} />
        : <p className="ev-form-error" role="status">{t("events.imageLoadError")}</p>}
    </div>
  );
}

function formatDate(value, language, timezone) {
  return value ? new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short", timeZone: timezone || "Africa/Tunis" }).format(new Date(value)) : "—";
}

function Toast({ toast, onDismiss }) {
  if (!toast) return null;
  return (
    <div
      className={`ev-toast ev-toast--${toast.type}`}
      role={toast.type === "error" ? "alert" : "status"}
      onClick={onDismiss}
    >
      <span className="ev-toast__icon">{toast.type === "success" ? <FiCheck size={15} /> : <FiX size={15} />}</span>
      <span>{toast.message}</span>
    </div>
  );
}

export default function AdminEvents() {
  const { t, i18n } = useTranslation();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [dateError, setDateError] = useState("");
  const [formationCategories, setFormationCategories] = useState([]);
  const [categoryLoadError, setCategoryLoadError] = useState(false);
  const [participants, setParticipants] = useState(null);
  const [shareEvent, setShareEvent] = useState(null);
  const [whatsappAnnouncement, setWhatsAppAnnouncement] = useState(null);
  const [shareCopyState, setShareCopyState] = useState("");
  const [deletingEventId, setDeletingEventId] = useState(null);
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [pendingCancelEvent, setPendingCancelEvent] = useState(null);
  const [cancelEventError, setCancelEventError] = useState("");
  const [cancelingEventId, setCancelingEventId] = useState(null);
  const [cancelEventFromForm, setCancelEventFromForm] = useState(false);
  const [toast, setToast] = useState(null);
  const submitLock = useRef(false);
  const deleteLock = useRef(false);
  const cancelLock = useRef(false);
  const cancelConfirmationAccepted = useRef(false);
  const eventFormRef = useRef(null);
  const shareQrRef = useRef(null);
  const toastTimer = useRef(null);
  const registrationUrl = shareEvent
    ? new URL(getEventRegistrationPath(shareEvent), window.location.origin).toString()
    : "";

  const showToast = useCallback((type, message) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ type, message });
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    let active = true;
    formationsService.getAll()
      .then(({ data }) => {
        if (active) setFormationCategories(data.map(({ title }) => title).filter(Boolean));
      })
      .catch((err) => {
        console.error("Failed to load formation categories for events", err);
        if (active) setCategoryLoadError(true);
      });
    return () => { active = false; };
  }, []);

  const availableCategories = [...categorySuggestions, ...formationCategories.map((value) => ({ value }))]
    .filter((category, index, categories) =>
      categories.findIndex((item) => item.value.trim().toLocaleLowerCase() === category.value.trim().toLocaleLowerCase()) === index
    );

  const load = useCallback(() => {
    eventsService.getAdmin()
      .then(({ data }) => { setEvents(data.events || []); setError(""); })
      .catch((err) => setError(err.response?.data?.message || t("events.loadError")))
      .finally(() => setLoading(false));
  }, [t]);
  useEffect(() => { load(); }, [load]);

  const openForm = (event, duplicate = false) => {
    setError("");
    setDateError("");
    setForm(event ? duplicate ? {
      ...emptyForm,
      ...buildEventDuplicateDraft(event, t("events.copySuffix")),
      startsAt: localDateValue(event.startsAt),
      endsAt: localDateValue(event.endsAt),
    } : {
      ...emptyForm,
      ...event,
      startsAt: localDateValue(event.startsAt),
      endsAt: localDateValue(event.endsAt),
      capacity: event.capacity ?? "",
    } : emptyForm);
    setModal(duplicate ? "create" : event || "create");
  };

  const updateField = (key) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (key === "startsAt" || key === "endsAt") setDateError("");
    setError("");
    setForm((previous) => ({
      ...previous,
      [key]: value,
      ...(key === "mode" && value === "onsite" ? { meetingUrl: "" } : {}),
      ...(key === "mode" && value === "online" ? { location: "" } : {}),
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (submitLock.current) return;

    const startTime = new Date(form.startsAt).getTime();
    const endTime = form.endsAt ? new Date(form.endsAt).getTime() : null;
    if (!Number.isFinite(startTime) || (form.endsAt && !Number.isFinite(endTime)) ||
        (endTime !== null && endTime <= startTime)) {
      setDateError(t("events.invalidDateRange"));
      return;
    }
    if ((form.image && !isHttpUrl(form.image)) ||
        (form.mode !== "onsite" && form.meetingUrl && !isHttpUrl(form.meetingUrl))) {
      setError(t("events.invalidUrl"));
      return;
    }
    if (form.sessionUrl && !isSafeHttpsUrl(form.sessionUrl)) {
      setError(t("events.invalidSessionUrl"));
      return;
    }

    if (
      modal !== "create" &&
      modal.status !== "cancelled" &&
      form.status === "cancelled" &&
      !cancelConfirmationAccepted.current
    ) {
      setCancelEventError("");
      setCancelEventFromForm(true);
      setPendingCancelEvent(modal);
      return;
    }
    cancelConfirmationAccepted.current = false;

    submitLock.current = true;
    setSubmitting(true);
    setError("");
    const payload = {
      ...form,
      startsAt: new Date(form.startsAt).toISOString(),
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
      capacity: form.capacity === "" ? null : Number(form.capacity),
    };
    try {
      const shouldOfferWhatsApp = payload.status === "published" &&
        (modal === "create" || modal.status !== "published");
      const response = modal === "create"
        ? await eventsService.create(payload)
        : await eventsService.update(modal._id, payload);
      setModal(null);
      load();
      if (shouldOfferWhatsApp && response.data.event) {
        setWhatsAppAnnouncement({ id: response.data.event._id, type: "event" });
      }
    } catch (err) {
      setError(err.response?.data?.message || t("events.actionError"));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const confirmCancelEvent = async () => {
    if (!pendingCancelEvent || cancelLock.current) return;

    if (cancelEventFromForm) {
      cancelConfirmationAccepted.current = true;
      setPendingCancelEvent(null);
      setCancelEventFromForm(false);
      eventFormRef.current?.requestSubmit();
      return;
    }

    cancelLock.current = true;
    setCancelingEventId(pendingCancelEvent._id);
    setCancelEventError("");
    try {
      await eventsService.update(pendingCancelEvent._id, { status: "cancelled" });
      setPendingCancelEvent(null);
      load();
      showToast("success", t("events.cancelSuccess"));
    } catch (err) {
      setCancelEventError(err.response?.data?.message || t("events.actionError"));
    } finally {
      cancelLock.current = false;
      setCancelingEventId(null);
    }
  };

  const setStatus = async (event, status) => {
    if (status === "cancelled" && event.status !== "cancelled") {
      setCancelEventError("");
      setCancelEventFromForm(false);
      setPendingCancelEvent(event);
      return;
    }
    setError("");
    try {
      await eventsService.update(event._id, { status });
      load();
      if (status === "published" && event.status !== "published") {
        setWhatsAppAnnouncement({ id: event._id, type: "event" });
      }
    } catch (err) {
      setError(err.response?.data?.message || t("events.actionError"));
    }
  };

  const showParticipants = async (event) => {
    setError("");
    try {
      const { data } = await eventsService.getRegistrations(event._id);
      setParticipants({ event, rows: data.registrations || [] });
    } catch (err) {
      setError(err.response?.data?.message || t("events.loadError"));
    }
  };

  const copyRegistrationUrl = async () => {
    try {
      await navigator.clipboard.writeText(registrationUrl);
      setShareCopyState("copied");
    } catch {
      setShareCopyState("copyError");
    }
    window.setTimeout(() => setShareCopyState(""), 3000);
  };

  const downloadRegistrationQr = () => {
    const svg = shareQrRef.current?.querySelector("svg");
    if (!svg) return;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `inscription-${shareEvent._id}.svg`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const removeEvent = async () => {
    const event = pendingDeleteEvent;
    if (!event) return;
    if (deleteLock.current) return;

    deleteLock.current = true;
    setDeletingEventId(event._id);
    setDeleteError("");
    try {
      await eventsService.deleteEvent(event._id);
      setEvents((current) => current.filter(({ _id }) => _id !== event._id));
      setPendingDeleteEvent(null);
      showToast("success", t("events.deleteSuccess"));
    } catch (err) {
      const message = err.response?.data?.message || t("events.deleteError");
      setDeleteError(message);
    } finally {
      deleteLock.current = false;
      setDeletingEventId(null);
    }
  };

  const exportEmails = () => {
    if (!participants) return;
    const { doc, filename } = buildEventParticipantEmailsPdf(
      participants.event,
      participants.rows,
      t,
      i18n.language,
    );
    doc.save(filename);
  };

  return (
    <DashboardLayout title={t("events.adminTitle")} subtitle={t("events.adminSubtitle")}>
      <div className="sd-root">
        <div className="af-card">
          <div className="af-toolbar">
            <h1 className="af-toolbar-title">{t("events.adminTitle")}</h1>
            <button className="btn btn-primary" type="button" onClick={() => openForm(null)}><FiPlus size={16} />{t("events.create")}</button>
          </div>
          {error && <p className="ev-form-error" role="alert">{error}</p>}
          {loading ? <div className="sd-skeleton" style={{ height: 220 }} />
            : events.length === 0 ? <div className="sd-empty-box"><FiCalendar size={28} /><p>{t("events.adminEmpty")}</p></div>
              : <div className="af-table-wrap"><table className="af-table">
                <thead><tr><th>{t("events.titleField")}</th><th>{t("events.date")}</th><th>{t("events.status")}</th><th>{t("events.participants")}</th><th /></tr></thead>
                <tbody>{events.map((event) => (
                  <tr key={event._id}>
                    <td className="af-cell-title">{event.title}<small className="ev-admin-category">{event.category}</small></td>
                    <td>{formatDate(event.startsAt, i18n.language, event.timezone)}</td>
                    <td><span className={`badge ${event.status === "published" ? "badge-success" : event.status === "cancelled" ? "badge-danger" : "badge-warning"}`}>{t(`events.statuses.${event.status}`)}</span></td>
                    <td>{t("events.participantsCount", { count: event.registrationCount })}{event.capacity !== null ? ` / ${event.capacity}` : ""}</td>
                    <td><AdminRowActions
                      ariaLabel={t("adminFormations.actionsAriaLabel")}
                      actions={[
                        { label: t("events.edit"), onClick: () => openForm(event) },
                        { label: t("events.duplicate"), onClick: () => openForm(event, true) },
                        { label: t("events.viewParticipants"), onClick: () => showParticipants(event) },
                        ...(event.status === "published" ? [{ label: t("whatsappAnnouncement.adminAction"), onClick: () => setWhatsAppAnnouncement({ id: event._id, type: "event" }) }] : []),
                        ...(event.status === "published" ? [{ label: t("eventRegistration.shareQr"), onClick: () => { setShareCopyState(""); setShareEvent(event); } }] : []),
                        ...(event.status === "draft" ? [{ label: t("events.publish"), onClick: () => setStatus(event, "published") }] : []),
                        ...(event.status === "published" ? [{ label: t("events.cancelEvent"), onClick: () => setStatus(event, "cancelled") }] : []),
                        ...(event.status !== "archived" && (event.status !== "published" || new Date(event.startsAt) <= new Date()) ? [{ label: t("events.archive"), onClick: () => setStatus(event, "archived") }] : []),
                        { label: deletingEventId === event._id ? t("events.deleting") : t("events.delete"), danger: true, disabled: deletingEventId !== null, onClick: () => { setError(""); setDeleteError(""); setPendingDeleteEvent(event); } },
                      ]}
                    /></td>
                  </tr>
                ))}</tbody>
              </table></div>}
        </div>
      </div>

      {modal && <Modal title={modal === "create" ? t("events.create") : t("events.edit")} onClose={() => !submitting && setModal(null)} maxWidth={820}>
        <form ref={eventFormRef} className="ev-form" onSubmit={submit}>
          <section className="ev-form-section">
            <div className="ev-form-section__heading">
              <h2>{t("events.generalSection")}</h2>
              <p>{t("events.generalHint")}</p>
            </div>
            <label>{t("events.titleField")}<input required maxLength={160} value={form.title} onChange={updateField("title")} /></label>
            <label>{t("events.descriptionField")}<textarea required maxLength={10000} rows={7} value={form.description} onChange={updateField("description")} /></label>
            <label>
              {t("events.category")}
              <input required maxLength={80} list="event-category-suggestions" value={form.category} onChange={updateField("category")} />
              <datalist id="event-category-suggestions">{availableCategories.map(({ value, labelKey }) => <option key={value} value={value} label={labelKey ? t(labelKey) : undefined} />)}</datalist>
              <small>{categoryLoadError ? t("events.categoryLoadError") : t("events.categoryHint")}</small>
            </label>
            <label>{t("events.imageUrl")}<input type="url" value={form.image} onChange={updateField("image")} placeholder="https://" /></label>
            <EventImagePreview key={form.image} src={form.image} alt={form.title || t("events.imagePreview")} t={t} />
          </section>

          <section className="ev-form-section">
            <div className="ev-form-section__heading">
              <h2>{t("events.dateLocationSection")}</h2>
              <p>{t("events.dateLocationHint")}</p>
            </div>
            <div className="ev-form-grid">
              <label>{t("events.startDate")}<input type="datetime-local" required value={form.startsAt} onChange={updateField("startsAt")} /></label>
              <label>{t("events.endDate")}<input type="datetime-local" value={form.endsAt} onChange={updateField("endsAt")} /></label>
            </div>
            {dateError && <p className="ev-form-error" role="alert">{dateError}</p>}
            <div className="ev-form-grid">
              <label>{t("events.timezone")}<input required readOnly value={form.timezone} /></label>
              <label>{t("events.mode")}<select value={form.mode} onChange={updateField("mode")}><option value="onsite">{t("events.modes.onsite")}</option><option value="online">{t("events.modes.online")}</option><option value="hybrid">{t("events.modes.hybrid")}</option></select></label>
            </div>
            {form.mode !== "online" && <label>{t("events.location")}<input required value={form.location} onChange={updateField("location")} /></label>}
            {form.mode !== "onsite" && <label>{t("events.meetingUrl")}<input required type="url" value={form.meetingUrl} onChange={updateField("meetingUrl")} placeholder="https://" /></label>}
            <label>{t("events.sessionUrl")}<input type="url" value={form.sessionUrl} onChange={updateField("sessionUrl")} placeholder="https://" /><small>{t("events.sessionUrlHint")}</small></label>
          </section>

          <section className="ev-form-section">
            <div className="ev-form-section__heading">
              <h2>{t("events.registrationSection")}</h2>
              <p>{t("events.registrationHint")}</p>
            </div>
            <div className="ev-capacity-control">
              <label className="ev-checkbox"><input type="checkbox" checked={form.capacity === ""} onChange={(e) => setForm((previous) => ({ ...previous, capacity: e.target.checked ? "" : "1" }))} />{t("events.unlimited")}</label>
              {form.capacity !== "" && <label>{t("events.capacity")}<input type="number" min="1" step="1" required value={form.capacity} onChange={updateField("capacity")} /></label>}
            </div>
            <label className="ev-checkbox"><input type="checkbox" checked={form.registrationRequired} onChange={updateField("registrationRequired")} />{t("events.registrationRequiredForParticipation")}</label>
          </section>

          <section className="ev-form-section">
            <div className="ev-form-section__heading">
              <h2>{t("events.publicationSection")}</h2>
              <p>{t("events.publicationHint")}</p>
            </div>
            <label>{t("events.status")}<select value={form.status} onChange={updateField("status")}>{(modal === "create" || modal.status !== "published") && <option value="draft">{t("events.statuses.draft")}</option>}<option value="published">{t("events.statuses.published")}</option><option value="cancelled">{t("events.statuses.cancelled")}</option><option value="archived">{t("events.statuses.archived")}</option></select></label>
          </section>
          {error && <p className="ev-form-error" role="alert">{error}</p>}
          <div className="modal-footer"><button type="button" className="btn btn-ghost" onClick={() => setModal(null)} disabled={submitting}>{t("common.cancel")}</button><button type="submit" className="btn btn-primary ev-form-submit" disabled={submitting}>{submitting ? t("events.saving") : t("common.save")}</button></div>
        </form>
      </Modal>}

      {shareEvent && <Modal title={t("eventRegistration.shareTitle")} onClose={() => setShareEvent(null)} maxWidth={480}>
        <div className="ev-share-registration">
          <h2>{shareEvent.title}</h2>
          <p>{t("eventRegistration.shareDescription")}</p>
          <div className="ev-share-registration__qr" ref={shareQrRef}>
            <QRCodeSVG value={registrationUrl} size={190} level="M" title={t("eventRegistration.qrTitle")} />
          </div>
          <div className="ev-share-registration__url" dir="ltr">{registrationUrl}</div>
          <div className="ev-share-registration__actions">
            <button type="button" className="btn btn-ghost" onClick={copyRegistrationUrl}>
              <FiCopy size={16} />{t(`eventRegistration.${shareCopyState || "copyLink"}`)}
            </button>
            <button type="button" className="btn btn-primary" onClick={downloadRegistrationQr}>
              <FiDownload size={16} />{t("eventRegistration.downloadQr")}
            </button>
          </div>
        </div>
      </Modal>}

      {whatsappAnnouncement && <WhatsAppRecipientsModal
        item={whatsappAnnouncement}
        loadRecipients={eventsService.getWhatsAppRecipients}
        onClose={() => setWhatsAppAnnouncement(null)}
      />}

      {pendingDeleteEvent && <DestructiveActionModal
        title={t("events.deleteTitle")}
        description={t("events.deleteConfirmation")}
        itemName={pendingDeleteEvent.title}
        consequence={t("events.deleteWarning")}
        error={deleteError}
        isLoading={deletingEventId !== null}
        cancelLabel={t("adminDestructive.return")}
        confirmLabel={t("adminDestructive.confirmDelete")}
        loadingLabel={t("events.deleting")}
        onCancel={() => {
          if (deletingEventId === null) {
            setPendingDeleteEvent(null);
            setDeleteError("");
          }
        }}
        onConfirm={removeEvent}
      />}

      {pendingCancelEvent && <DestructiveActionModal
        title={t("events.cancelEvent")}
        description={t("events.cancelConfirmation")}
        itemName={pendingCancelEvent.title}
        consequence={t("events.cancelWarning")}
        error={cancelEventError}
        isLoading={cancelingEventId !== null}
        cancelLabel={t("adminDestructive.return")}
        confirmLabel={t("adminDestructive.confirmCancel")}
        loadingLabel={t("adminDestructive.processing")}
        isCancellation
        onCancel={() => {
          if (cancelingEventId === null) {
            setPendingCancelEvent(null);
            setCancelEventFromForm(false);
            cancelConfirmationAccepted.current = false;
          }
        }}
        onConfirm={confirmCancelEvent}
      />}

      {participants && <Modal title={t("events.participantsFor", { title: participants.event.title, count: participants.rows.length })} onClose={() => setParticipants(null)} maxWidth={620}>
        {participants.rows.length === 0 ? <p>{t("events.noParticipants")}</p> : <div className="ev-participants">{participants.rows.map(({ _id, student, createdAt, status }) => <div key={_id}><strong>{student?.name}</strong><span>{student?.email}</span><small>{t("events.participantDate")}: {formatDate(createdAt, i18n.language, participants.event.timezone)}</small><small>{t("events.participantStatus")}: {t(`events.registrationStatuses.${status}`)}</small></div>)}</div>}
        <div className="ev-participants__export">
          <button className="btn btn-primary" type="button" onClick={exportEmails}>
            <FiDownload size={16} /> {t("events.exportEmailsPdf")}
          </button>
        </div>
      </Modal>}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </DashboardLayout>
  );
}
