import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  ArrowDownToLine,
  ArrowUpRight,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  ImagePlus,
  Mail,
  MapPin,
  MessageSquareText,
  MonitorPlay,
  Star,
  UserRound,
  Video,
  X,
} from "lucide-react";
import { BRAND_NAME, BRAND_PREFIX } from "../constants/brand.js";
import BrandName from "../components/common/BrandName.jsx";
import { useDocumentMeta, NOINDEX_FOLLOW } from "../hooks/useDocumentMeta.js";
import "./EventFeedbackPreviewPage.css";

/* Maquette de validation : les exemples ci-dessous (avis, événements, lieu,
   e-mail) sont des données de démonstration et restent tels quels ; seule
   l'interface (libellés, boutons, aides) est traduite. */
const feedbackExamples = [
  {
    id: "feedback-1",
    eventId: "event-x",
    name: "Amira Ben Salem",
    date: "6 novembre 2026",
    rating: 5,
    text: "Atelier très enrichissant, avec des exemples concrets et une équipe à l'écoute. J'ai appris à mieux structurer mes prompts.",
    image: "",
    published: false,
  },
  {
    id: "feedback-2",
    eventId: "event-y",
    name: "Youssef Trabelsi",
    date: "6 novembre 2026",
    rating: 4,
    text: "Très bonne organisation et contenu utile. J'aurais aimé avoir un peu plus de temps pour les exercices pratiques.",
    image: "",
    published: false,
  },
  {
    id: "feedback-3",
    eventId: "event-z",
    name: "Sarra Gharbi",
    date: "5 novembre 2026",
    rating: 5,
    text: "Une expérience motivante, claire et directement applicable dans mes projets.",
    image: "",
    published: false,
  },
  {
    id: "feedback-4",
    eventId: "event-y",
    name: "Nour Ben Amor",
    date: "4 novembre 2026",
    rating: 5,
    text: "Une rencontre inspirante et des échanges très utiles avec les intervenants.",
    image: "",
    published: false,
  },
];

const eventExamples = [
  { id: "event-x", title: "Atelier IA Générative", date: "5 novembre 2026" },
  { id: "event-y", title: "Conférence Carrières Tech", date: "4 novembre 2026" },
  { id: "event-z", title: "Atelier CV & LinkedIn", date: "3 novembre 2026" },
];

const eventDetails = {
  id: "event-x",
  title: "Atelier IA Générative",
  date: "Jeudi 5 novembre 2026",
  time: "14:00 – 16:00",
  location: "FIQR Coworking Space, Ariana",
  mode: "onsite",
};

function PreviewModal({ title, onClose, children, className = "" }) {
  const { t } = useTranslation();
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="evp-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`evp-modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="evp-modal-title"
      >
        <div className="evp-modal__header">
          <h2 id="evp-modal-title">{title}</h2>
          <button className="evp-icon-button" type="button" onClick={onClose} aria-label={t("common.close")}>
            <X size={19} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function RatingStars({ rating, onChange, label }) {
  const { t } = useTranslation();
  return (
    <div className="evp-rating" role="group" aria-label={label || t("eventFeedbackPreview.ratingGroup")}>
      {[1, 2, 3, 4, 5].map((value) => (
        <button
          key={value}
          type="button"
          className={`evp-rating__star${value <= rating ? " is-active" : ""}`}
          onClick={() => onChange(value)}
          aria-label={t("eventFeedbackPreview.star", { count: value })}
          aria-pressed={value === rating}
        >
          <Star size={25} fill={value <= rating ? "currentColor" : "none"} />
        </button>
      ))}
    </div>
  );
}

function EventPreview({ onOpenFeedback, publishedFeedbacks }) {
  const { t } = useTranslation();
  return (
    <>
      <section className="evp-event-hero">
        <div className="evp-event-hero__copy">
          <span className="evp-eyebrow"><span className="evp-status-dot" /> {t("eventFeedbackPreview.hero.ended")}</span>
          <h1>{eventDetails.title}</h1>
          <p>{t("eventFeedbackPreview.hero.thanks")}</p>
          <div className="evp-event-hero__actions">
            <button className="evp-button evp-button--primary" type="button" onClick={onOpenFeedback}>
              <MessageSquareText size={17} /> {t("eventFeedbackPreview.hero.giveFeedback")}
            </button>
            <a className="evp-button evp-button--quiet" href="#evp-about">
              {t("eventFeedbackPreview.about")} <ArrowUpRight size={16} />
            </a>
          </div>
        </div>
        <div className="evp-hero-art" aria-hidden="true">
          <div className="evp-hero-art__orb evp-hero-art__orb--one" />
          <div className="evp-hero-art__orb evp-hero-art__orb--two" />
          <div className="evp-hero-art__card">
            <div className="evp-hero-art__icon"><MonitorPlay size={31} /></div>
            <span>{BRAND_NAME}</span>
            <strong>Learn. Build. Connect.</strong>
            <div className="evp-hero-art__line" />
          </div>
          <div className="evp-hero-art__spark evp-hero-art__spark--one" />
          <div className="evp-hero-art__spark evp-hero-art__spark--two" />
        </div>
      </section>

      <section className="evp-details-strip" aria-label={t("eventFeedbackPreview.detailsLabel")}>
        <div className="evp-detail-item">
          <span className="evp-detail-item__icon"><CalendarDays size={19} /></span>
          <span><small>{t("events.dateLabel")}</small><strong>{eventDetails.date}</strong></span>
        </div>
        <div className="evp-detail-item">
          <span className="evp-detail-item__icon"><Clock3 size={19} /></span>
          <span><small>{t("eventFeedbackPreview.timeLabel")}</small><strong>{eventDetails.time}</strong></span>
        </div>
        <div className="evp-detail-item">
          <span className="evp-detail-item__icon"><MapPin size={19} /></span>
          <span><small>{t("events.locationLabel")}</small><strong>{eventDetails.location}</strong></span>
        </div>
        <div className="evp-detail-item">
          <span className="evp-detail-item__icon"><Video size={19} /></span>
          <span><small>{t("events.modeLabel")}</small><strong>{t(`events.modes.${eventDetails.mode}`)}</strong></span>
        </div>
      </section>

      <section className="evp-about" id="evp-about">
        <div className="evp-section-heading">
          <div>
            <span className="evp-eyebrow">{t("eventFeedbackPreview.aboutEyebrow")}</span>
            <h2>{t("eventFeedbackPreview.about")}</h2>
          </div>
          <p>Un moment pour apprendre, pratiquer et échanger autour de l’intelligence artificielle.</p>
        </div>
        <div className="evp-about__body">
          <p>
            Pendant cet atelier, les participants ont exploré les bases de l’IA générative,
            testé des outils actuels et découvert comment les intégrer dans leurs projets.
          </p>
          <a className="evp-replay-link" href="#evp-location">
            <span className="evp-replay-link__icon"><MonitorPlay size={20} /></span>
            <span><strong>{t("eventFeedbackPreview.infoLinkTitle")}</strong><small>{t("eventFeedbackPreview.infoLinkText")}</small></span>
            <ArrowUpRight size={19} />
          </a>
        </div>
      </section>

      <section className="evp-public-feedback">
        <div className="evp-section-heading">
          <div>
            <span className="evp-eyebrow">{t("eventFeedbackPreview.verifiedEyebrow")}</span>
            <h2>{t("events.feedback.publicTitle")}</h2>
          </div>
          <span className="evp-public-feedback__count">{t("events.feedback.publishedCount", { count: publishedFeedbacks.length })}</span>
        </div>
        {publishedFeedbacks.length ? (
          <div className="evp-public-feedback__grid">
            {publishedFeedbacks.map((feedback) => (
              <article className="evp-public-feedback__card" key={feedback.id}>
                <div className="evp-feedback-card__stars" aria-label={t("events.feedback.ratingLabel", { rating: feedback.rating })}>
                  {Array.from({ length: 5 }, (_, index) => <Star key={index} size={16} fill={index < feedback.rating ? "currentColor" : "none"} />)}
                </div>
                <p>{feedback.text}</p>
                <div className="evp-public-feedback__author">
                  <span className="evp-feedback-card__avatar">
                    {feedback.image ? <img src={feedback.image} alt="" /> : <UserRound size={20} />}
                  </span>
                  <span><strong>{feedback.name}</strong><small>{t("events.feedback.verifiedParticipant")} · {feedback.date}</small></span>
                  <CheckCircle2 size={17} aria-label={t("eventFeedbackPreview.verifiedAria")} />
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="evp-public-feedback__empty">
            <MessageSquareText size={20} />
            <span>{t("events.feedback.noPublished")}</span>
          </div>
        )}
      </section>

      <section className="evp-location" id="evp-location">
        <div className="evp-section-heading">
          <div>
            <span className="evp-eyebrow">{t("eventFeedbackPreview.locationEyebrow")}</span>
            <h2>{t("eventFeedbackPreview.locationTitle")}</h2>
          </div>
          <a
            className="evp-map-link"
            href="https://www.google.com/maps/search/?api=1&query=FIQR+Coworking+Space+Ariana+Tunisia"
            target="_blank"
            rel="noreferrer"
          >
            {t("eventFeedbackPreview.openMaps")} <ArrowUpRight size={16} />
          </a>
        </div>
        <div className="evp-map">
          <iframe
            title={t("eventFeedbackPreview.mapTitle", { place: eventDetails.location })}
            src="https://maps.google.com/maps?q=FIQR%20Coworking%20Space%2C%20Ariana%2C%20Tunisia&output=embed"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
          <div className="evp-map__location">
            <MapPin size={18} />
            <span><strong>FIQR Coworking Space</strong><small>Ariana, Tunisie</small></span>
          </div>
        </div>
      </section>
    </>
  );
}

function FeedbackModal({ onClose, onSubmitted }) {
  const { t } = useTranslation();
  const [firstName, setFirstName] = useState("Amira");
  const [lastName, setLastName] = useState("Ben Salem");
  const [message, setMessage] = useState("");
  const [rating, setRating] = useState(5);
  const [photo, setPhoto] = useState("");
  const [photoName, setPhotoName] = useState("");
  const [photoError, setPhotoError] = useState("");

  const handlePhotoChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoError("");
    const reader = new FileReader();
    reader.onload = () => {
      setPhoto(String(reader.result || ""));
      setPhotoName(file.name);
    };
    reader.onerror = () => setPhotoError(t("eventFeedbackPreview.form.photoError"));
    reader.readAsDataURL(file);
  };

  const submit = (event) => {
    event.preventDefault();
    onSubmitted({
      name: `${firstName.trim()} ${lastName.trim()}`.trim(),
      rating,
      text: message.trim(),
      image: photo,
    });
  };

  return (
    <PreviewModal title={t("eventFeedbackPreview.form.title")} onClose={onClose} className="evp-feedback-modal">
      <form className="evp-feedback-form" onSubmit={submit}>
        <p className="evp-form-intro">{t("eventFeedbackPreview.form.intro")}</p>
        <div className="evp-form-grid">
          <label>{t("events.feedback.firstName")}<input value={firstName} onChange={(event) => setFirstName(event.target.value)} required /></label>
          <label>{t("events.feedback.lastName")}<input value={lastName} onChange={(event) => setLastName(event.target.value)} required /></label>
        </div>
        <label className="evp-field-label">{t("eventFeedbackPreview.form.photo")} <span>{t("events.feedback.optional")}</span></label>
        <label className="evp-photo-upload">
          {photo
            ? <img src={photo} alt={t("eventFeedbackPreview.form.photoAlt")} />
            : <span className="evp-photo-upload__icon"><ImagePlus size={21} /></span>}
          <span><strong>{photoName || t("events.feedback.photo")}</strong><small>{t("eventFeedbackPreview.form.formats")}</small></span>
          <span className="evp-photo-upload__action">{photo ? t("eventFeedbackPreview.form.change") : t("eventFeedbackPreview.form.browse")}</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhotoChange} />
        </label>
        {photoError && <p className="evp-photo-error" role="alert">{photoError}</p>}
        <label>{t("events.feedback.comment")}
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder={t("eventFeedbackPreview.form.commentPlaceholder")}
            rows={4}
            maxLength={1000}
            required
          />
        </label>
        <div className="evp-rating-field">
          <span className="evp-field-label">{t("events.feedback.rating")}</span>
          <RatingStars rating={rating} onChange={setRating} />
          <small>{rating}/5</small>
        </div>
        <div className="evp-preview-note">
          <BellRing size={16} /> {t("eventFeedbackPreview.form.previewNote")}
        </div>
        <button className="evp-button evp-button--primary evp-button--full" type="submit">
          {t("events.feedback.submit")} <ArrowUpRight size={17} />
        </button>
      </form>
    </PreviewModal>
  );
}

function CelebrationModal({ onClose }) {
  const { t } = useTranslation();
  return (
    <PreviewModal title={t("eventFeedbackPreview.thanks.title")} onClose={onClose} className="evp-celebration-modal">
      <div className="evp-celebration">
        <div className="evp-celebration__stars" aria-hidden="true">
          <Star className="evp-celebration__star evp-celebration__star--one" size={25} fill="currentColor" />
          <Star className="evp-celebration__star evp-celebration__star--two" size={34} fill="currentColor" />
          <Star className="evp-celebration__star evp-celebration__star--three" size={21} fill="currentColor" />
          <span><Check size={33} /></span>
        </div>
        <h3>{t("eventFeedbackPreview.thanks.heading")}</h3>
        <p>{t("eventFeedbackPreview.thanks.text", { brand: BRAND_NAME })}</p>
        <button className="evp-button evp-button--primary" type="button" onClick={onClose}>{t("eventFeedbackPreview.thanks.continue")}</button>
      </div>
    </PreviewModal>
  );
}

function EmailPreview({ kind, onClose }) {
  const { t } = useTranslation();
  const isFeedback = kind === "feedback";
  return (
    <PreviewModal title={isFeedback ? t("eventFeedbackPreview.email.afterTitle") : t("eventFeedbackPreview.email.reminderTitle")} onClose={onClose} className="evp-email-modal">
      <div className="evp-email">
        <div className="evp-email__from"><span className="evp-email__logo">{BRAND_PREFIX[0]}</span><span><strong>{BRAND_NAME}</strong><small>contact@9antra.tn</small></span></div>
        <div className="evp-email__subject"><small>{t("eventFeedbackPreview.email.subject")}</small><strong>{isFeedback ? "Votre avis sur l’Atelier IA Générative" : "Votre événement commence dans 6 heures"}</strong></div>
        <p>Bonjour Amira,</p>
        <p>{isFeedback
          ? "Merci d’avoir participé à notre Atelier IA Générative. Votre avis nous aide à améliorer les prochaines éditions."
          : "Petit rappel : votre Atelier IA Générative commence aujourd’hui. Retrouvez ci-dessous les informations pratiques."}</p>
        <div className="evp-email__event">
          <strong>{eventDetails.title}</strong>
          <span><CalendarDays size={15} /> {eventDetails.date}</span>
          <span><Clock3 size={15} /> {eventDetails.time}</span>
          <span><MapPin size={15} /> {eventDetails.location}</span>
        </div>
        <button className="evp-button evp-button--primary" type="button" onClick={onClose}>
          {isFeedback ? "Donner mon avis" : "Voir les détails"} <ArrowUpRight size={16} />
        </button>
        <small className="evp-email__disclaimer">{t("eventFeedbackPreview.email.disclaimer")}</small>
      </div>
    </PreviewModal>
  );
}

function AdminFeedbackPreview({
  events,
  feedbacks,
  selectedEventId,
  selectedIds,
  selectedFeedbacks,
  csvDownloadUrl,
  onSelectEvent,
  onBackToEvents,
  onToggle,
  onToggleAll,
  onTogglePublish,
}) {
  const { t } = useTranslation();
  const selectedEvent = events.find((event) => event.id === selectedEventId);
  const eventFeedbacks = feedbacks.filter((feedback) => feedback.eventId === selectedEventId);
  const allSelected = eventFeedbacks.length > 0 && selectedIds.length === eventFeedbacks.length;
  return (
    <section className="evp-admin">
      <div className="evp-admin__heading">
        <div>
          <span className="evp-eyebrow">{t("eventFeedbackPreview.admin.eyebrow")}</span>
          <h1>{t("eventFeedbackPreview.admin.title")}</h1>
          <p>{selectedEvent ? selectedEvent.title : t("eventFeedbackPreview.admin.intro", { brand: BRAND_NAME })}</p>
        </div>
        {selectedEvent && (
          <a
            className="evp-button evp-button--primary"
            href={csvDownloadUrl || undefined}
            download="feedback-evenement-apercu.csv"
            aria-disabled={!selectedFeedbacks.length}
            tabIndex={selectedFeedbacks.length ? 0 : -1}
          >
            <ArrowDownToLine size={17} /> {t("eventFeedbackPreview.admin.download", { count: selectedIds.length })}
          </a>
        )}
      </div>
      {!selectedEvent ? (
        <div className="evp-event-list">
          {events.map((event) => {
            const count = feedbacks.filter((feedback) => feedback.eventId === event.id).length;
            return (
              <button className="evp-event-list__card" key={event.id} type="button" onClick={() => onSelectEvent(event.id)}>
                <span className="evp-event-list__icon"><CalendarDays size={20} /></span>
                <span className="evp-event-list__info"><strong>{event.title}</strong><small>{event.date}</small></span>
                <span className="evp-event-list__count">{t("adminFeedbacks.eventFeedbacks.reviewsCount", { count })}</span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <button type="button" className="evp-back-events" onClick={onBackToEvents}>
            <ArrowLeft size={15} /> {t("adminFeedbacks.eventFeedbacks.backToEvents")}
          </button>
      <div className="evp-admin__toolbar">
        <label className="evp-select-all"><input type="checkbox" checked={allSelected} onChange={onToggleAll} /> {t("adminFeedbacks.eventFeedbacks.selectAll")}</label>
        <span>{t("eventFeedbackPreview.admin.received", { count: eventFeedbacks.length })} <span className="evp-admin__toolbar-dot" /> {selectedEvent.title}</span>
      </div>
      {eventFeedbacks.length ? (
        <div className="evp-feedback-grid">
        {eventFeedbacks.map((feedback) => (
          <article className={`evp-feedback-card${selectedIds.includes(feedback.id) ? " is-selected" : ""}`} key={feedback.id}>
            <label className="evp-feedback-card__check">
              <input
                type="checkbox"
                checked={selectedIds.includes(feedback.id)}
                onChange={() => onToggle(feedback.id)}
                aria-label={t("eventFeedbackPreview.admin.selectFeedback", { name: feedback.name })}
              />
            </label>
            <div className="evp-feedback-card__top">
              <span className="evp-feedback-card__avatar">
                {feedback.image ? <img src={feedback.image} alt="" /> : <UserRound size={23} />}
              </span>
              <span className="evp-feedback-card__person"><strong>{feedback.name}</strong><small>{feedback.date}</small></span>
              <span className="evp-feedback-card__verified"><CheckCircle2 size={15} /> {t("adminFeedbacks.eventFeedbacks.participant")}</span>
            </div>
            <div className="evp-feedback-card__stars" aria-label={t("events.feedback.ratingLabel", { rating: feedback.rating })}>
              {Array.from({ length: 5 }, (_, index) => <Star key={index} size={16} fill={index < feedback.rating ? "currentColor" : "none"} />)}
            </div>
            <p>{feedback.text}</p>
            <span className="evp-feedback-card__event"><CalendarDays size={14} /> {selectedEvent.title}</span>
            <div className="evp-feedback-card__publish">
              <span className={feedback.published ? "is-published" : ""}>
                {feedback.published ? t("eventFeedbackPreview.admin.published") : t("eventFeedbackPreview.admin.notPublished")}
              </span>
              <button
                type="button"
                className={`evp-publish-button${feedback.published ? " is-published" : ""}`}
                onClick={() => onTogglePublish(feedback.id)}
                aria-pressed={feedback.published}
              >
                {feedback.published ? <EyeOff size={15} /> : <Eye size={15} />}
                {feedback.published ? t("adminFeedbacks.eventFeedbacks.unpublish") : t("adminFeedbacks.eventFeedbacks.publish")}
              </button>
            </div>
          </article>
        ))}
        </div>
      ) : (
        <div className="evp-public-feedback__empty"><MessageSquareText size={20} /> {t("eventFeedbackPreview.admin.empty")}</div>
      )}
      <div className="evp-preview-note"><BellRing size={16} /> {t("eventFeedbackPreview.admin.demoNote")}</div>
        </>
      )}
    </section>
  );
}

export default function EventFeedbackPreviewPage() {
  const { t } = useTranslation();
  const [view, setView] = useState("student");
  const [modal, setModal] = useState("");
  const [emailKind, setEmailKind] = useState("reminder");
  const [feedbacks, setFeedbacks] = useState(feedbackExamples);
  const [selectedEventId, setSelectedEventId] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  // Maquette de validation (données de démonstration) : jamais indexée.
  useDocumentMeta({ title: `Aperçu feedback événement — ${BRAND_NAME}`, robots: NOINDEX_FOLLOW });
  const selectedFeedbacks = useMemo(
    () => feedbacks.filter((feedback) => selectedIds.includes(feedback.id) && (!selectedEventId || feedback.eventId === selectedEventId)),
    [feedbacks, selectedEventId, selectedIds],
  );
  const publishedFeedbacks = useMemo(
    () => feedbacks.filter((feedback) => feedback.eventId === eventDetails.id && feedback.published),
    [feedbacks],
  );
  const csvDownloadUrl = useMemo(() => {
    if (!selectedFeedbacks.length) return "";
    const escapeCsv = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["name", "date", "rating", "feedback"].map((column) => t(`eventFeedbackPreview.csv.${column}`)),
      ...selectedFeedbacks.map(({ name, date, rating, text }) => [name, date, rating, text]),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n")}`;
    return URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  }, [selectedFeedbacks, t]);

  useEffect(() => () => {
    if (csvDownloadUrl) URL.revokeObjectURL(csvDownloadUrl);
  }, [csvDownloadUrl]);

  const toggleFeedback = (id) => {
    setSelectedIds((current) => current.includes(id)
      ? current.filter((selectedId) => selectedId !== id)
      : [...current, id]);
  };

  const toggleAllFeedbacks = () => {
    const eventFeedbacks = feedbacks.filter((feedback) => feedback.eventId === selectedEventId);
    setSelectedIds((current) => current.length === eventFeedbacks.length
      ? []
      : eventFeedbacks.map(({ id }) => id));
  };

  const togglePublished = (id) => {
    setFeedbacks((current) => current.map((feedback) => (
      feedback.id === id ? { ...feedback, published: !feedback.published } : feedback
    )));
  };

  const handleFeedbackSubmitted = (feedback) => {
    setFeedbacks((current) => [{
      ...feedback,
      eventId: eventDetails.id,
      id: `preview-${Date.now()}`,
      date: t("eventFeedbackPreview.justNow"),
      published: false,
    }, ...current]);
    setModal("thanks");
  };

  return (
    <div className="evp-page">
      <header className="evp-topbar">
        <a className="evp-brand" href="/" aria-label={t("eventFeedbackPreview.homeAria", { brand: BRAND_NAME })}>
          <img src="/favicon.png" alt="" />
          <BrandName />
        </a>
        <div className="evp-view-switch" role="tablist" aria-label={t("eventFeedbackPreview.viewSwitchLabel")}>
          <button type="button" role="tab" aria-selected={view === "student"} className={view === "student" ? "is-active" : ""} onClick={() => setView("student")}>
            {t("eventFeedbackPreview.studentView")}
          </button>
          <button type="button" role="tab" aria-selected={view === "admin"} className={view === "admin" ? "is-active" : ""} onClick={() => setView("admin")}>
            {t("eventFeedbackPreview.adminView")}
          </button>
        </div>
        <span className="evp-preview-badge"><span /> {t("eventFeedbackPreview.interactiveBadge")}</span>
      </header>

      {view === "student" ? (
        <main className="evp-main">
          <div className="evp-preview-banner">
            <span><BellRing size={17} /> {t("eventFeedbackPreview.remindersBanner")}</span>
            <button type="button" onClick={() => { setEmailKind("reminder"); setModal("email"); }}>
              <Mail size={16} /> {t("eventFeedbackPreview.emailPreviewButton")}
            </button>
          </div>
          <EventPreview onOpenFeedback={() => setModal("feedback")} publishedFeedbacks={publishedFeedbacks} />
          <section className="evp-feedback-prompt">
            <div className="evp-feedback-prompt__icon"><MessageSquareText size={21} /></div>
            <div><strong>{t("eventFeedbackPreview.prompt.title")}</strong><p>{t("eventFeedbackPreview.prompt.text")}</p></div>
            <button className="evp-button evp-button--primary" type="button" onClick={() => setModal("feedback")}>{t("eventFeedbackPreview.prompt.button")}</button>
          </section>
          <section className="evp-after-event-email">
            <span className="evp-after-event-email__icon"><Mail size={18} /></span>
            <p><strong>{t("eventFeedbackPreview.afterEmail.title")}</strong><small>{t("eventFeedbackPreview.afterEmail.text")}</small></p>
            <button type="button" onClick={() => { setEmailKind("feedback"); setModal("email"); }}>{t("eventFeedbackPreview.afterEmail.button")} <ArrowUpRight size={15} /></button>
          </section>
        </main>
      ) : (
        <main className="evp-main evp-main--admin">
          <AdminFeedbackPreview
            events={eventExamples}
            feedbacks={feedbacks}
            selectedEventId={selectedEventId}
            selectedIds={selectedIds}
            selectedFeedbacks={selectedFeedbacks}
            csvDownloadUrl={csvDownloadUrl}
            onSelectEvent={(eventId) => { setSelectedEventId(eventId); setSelectedIds([]); }}
            onBackToEvents={() => { setSelectedEventId(""); setSelectedIds([]); }}
            onToggle={toggleFeedback}
            onToggleAll={toggleAllFeedbacks}
            onTogglePublish={togglePublished}
          />
        </main>
      )}

      <footer className="evp-footer">{BRAND_NAME} <span>·</span> {t("eventFeedbackPreview.footer")}</footer>

      {modal === "feedback" && <FeedbackModal onClose={() => setModal("")} onSubmitted={handleFeedbackSubmitted} />}
      {modal === "thanks" && <CelebrationModal onClose={() => setModal("")} />}
      {modal === "email" && <EmailPreview kind={emailKind} onClose={() => setModal("")} />}
    </div>
  );
}
