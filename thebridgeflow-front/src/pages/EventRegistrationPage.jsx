import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CalendarDays, MapPin, School, Send } from "lucide-react";
import SiteNavbar from "../components/common/SiteNavbar.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useRecaptchaCheckbox } from "../hooks/useRecaptchaCheckbox.jsx";
import { eventsService } from "../services/events.service.js";
import "./EventRegistration.css";

function formatEventDate(value, timezone, language) {
  return new Intl.DateTimeFormat(language, {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: timezone || "Africa/Tunis",
  }).format(new Date(value));
}

export default function EventRegistrationPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const captcha = useRecaptchaCheckbox();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    eventsService.getOne(id)
      .then(({ data }) => {
        if (active) {
          if (data.event.status !== "published" || new Date(data.event.startsAt) <= new Date()) {
            setLoadError(t("eventRegistration.closed"));
          } else {
            setEvent(data.event);
            setLoadError("");
          }
        }
      })
      .catch((requestError) => {
        if (active) setLoadError(requestError.response?.data?.message || t("eventRegistration.loadError"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, t]);

  const submit = async (submitEvent) => {
    submitEvent.preventDefault();
    if (captcha.missing) {
      setError(t("captcha.required"));
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const formData = new FormData(submitEvent.currentTarget);
      await eventsService.submitPublicRegistration(id, Object.fromEntries(formData.entries()), captcha.requestConfig);
      setSubmitted(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || t("eventRegistration.submitError"));
    } finally {
      captcha.reset();
      setSubmitting(false);
    }
  };

  return (
    <div className="event-registration-page">
      <SiteNavbar />
      <main className="event-registration">
        {loading || authLoading ? (
          <p className="event-registration__state" role="status">{t("eventRegistration.loading")}</p>
        ) : loadError || !event ? (
          <section className="event-registration__card">
            <h1>{t("eventRegistration.unavailableTitle")}</h1>
            <p role="alert">{loadError || t("eventRegistration.loadError")}</p>
            <Link className="event-registration__back" to="/events">{t("events.back")}</Link>
          </section>
        ) : (
          <section className="event-registration__card">
            <span className="event-registration__eyebrow">{t("eventRegistration.eyebrow")}</span>
            <h1>{submitted ? t("eventRegistration.successTitle") : t("eventRegistration.title")}</h1>
            <p className="event-registration__intro">
              {submitted ? t("eventRegistration.successDescription") : t("eventRegistration.description")}
            </p>

            <div className="event-registration__event">
              <h2>{event.title}</h2>
              <p><CalendarDays size={17} aria-hidden="true" />{formatEventDate(event.startsAt, event.timezone, i18n.language)}</p>
              {event.location && <p><MapPin size={17} aria-hidden="true" />{event.location}</p>}
            </div>

            {submitted ? (
              <Link className="event-registration__back" to="/events">{t("events.back")}</Link>
            ) : (
              <form className="event-registration__form" onSubmit={submit}>
                <label>
                  <span>{t("eventRegistration.fullName")}</span>
                  <input required name="fullName" maxLength={241} autoComplete="name" defaultValue={user?.name || ""} />
                </label>
                <div className="event-registration__grid">
                  <label>
                    <span>{t("eventRegistration.email")}</span>
                    <input required name="email" type="email" maxLength={254} autoComplete="email" defaultValue={user?.email || ""} />
                  </label>
                  <label>
                    <span>{t("eventRegistration.phone")}</span>
                    <input required name="phone" type="tel" maxLength={32} autoComplete="tel" defaultValue={user?.phone || ""} />
                  </label>
                </div>
                <label>
                  <span>{t("eventRegistration.city")}</span>
                  <select required name="eventCity" defaultValue="">
                    <option value="">{t("eventRegistration.chooseCity")}</option>
                    <option value="Tunis">{t("eventRegistration.tunis")}</option>
                    <option value="Sousse">{t("eventRegistration.sousse")}</option>
                  </select>
                </label>
                <label>
                  <span>{t("eventRegistration.university")} <small>{t("eventRegistration.optional")}</small></span>
                  <input name="university" maxLength={160} autoComplete="organization" defaultValue={user?.university || ""} />
                </label>
                {captcha.widget}
                {error && <p className="event-registration__error" role="alert">{error}</p>}
                <button className="event-registration__submit" type="submit" disabled={submitting}>
                  <Send size={17} aria-hidden="true" />
                  {submitting ? t("eventRegistration.sending") : t("eventRegistration.submit")}
                </button>
                <p className="event-registration__privacy"><School size={15} aria-hidden="true" />{t("eventRegistration.privacy")}</p>
              </form>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
