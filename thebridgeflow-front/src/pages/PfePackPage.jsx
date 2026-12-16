import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, BookOpen, Building2, CalendarClock, CheckCircle2, Clock3, Code2, FileText, Gift, GraduationCap, Mail, MapPin, Monitor, Phone, Trophy, University, UserRound } from "lucide-react";
import Modal from "../components/common/Modal.jsx";
import SiteNavbar from "../components/common/SiteNavbar.jsx";
import VideoTestimonialCarousel from "../components/common/VideoTestimonialCarousel.jsx";
import FormationCurriculumSection from "../components/common/FormationCurriculumSection.jsx";
import PricingPlansSection from "../components/common/PricingPlansSection.jsx";
import { DEFAULT_PROGRAM, PROGRAM_PAGES } from "../constants/programPages.js";
import { getFormationImage } from "../constants/formationImages.js";
import { buildWhatsAppLink } from "../utils/whatsapp.js";
import { TbBrandWhatsapp } from "react-icons/tb";
import { formationsService } from "../services/formations.service.js";
import { pfePackService } from "../services/pfePack.service.js";
import { settingsService } from "../services/settings.service.js";
// Vidéo de SiteSettings.testimonialVideos → format attendu par VideoTestimonialCarousel (même mapping que LandingPage).
import { toTestimonialItem } from "../utils/testimonialMedia.js";
import { useRecaptchaCheckbox } from "../hooks/useRecaptchaCheckbox.jsx";
import { useDocumentMeta } from "../hooks/useDocumentMeta.js";
import "./PfePackPage.css";

const FEATURED_TECHNOLOGIES = [
  "Mobile Development (Flutter + Node/Spring Boot)",
  "Full Stack Development (Spring Boot + Angular)",
  "Marketing Digital",
  "Business Intelligence (BI)",
  "Artificial Intelligence (AI Chatbot / Système de recommandation)",
  "Internet of Things (IoT)",
  "DevOps",
  "MERN Stack Development (React + Node)",
  "Cyber Security",
];

// « Autre » : plusieurs technologies séparées par un espace, une virgule, un point-virgule, / ou \.
function splitTechnologies(value) {
  return [...new Set(value.split(/[\s,;/\\]+/).map((item) => item.trim()).filter(Boolean))];
}

const createInitialFormData = () => ({
  fullName: "",
  phone: "",
  email: "",
  university: "",
  city: "",
  technologies: [],
  locationMode: "",
  preferredLocation: "",
  customLocation: "",
  consentConfirmed: false,
});

const isFutureAppointment = (date) => date.getTime() > Date.now();

const getFallbackTestimonials = (config) => config.testimonialGroups.flatMap((group) => group.fallback());

// Page publique d'un programme : « pfe-pack » (/pack-pfe) ou « summer-camp » (/summer-camp).
// Les routes passent une `key` différente par programme pour repartir d'un état vierge.
export default function PfePackPage({ program = DEFAULT_PROGRAM }) {
  const { t } = useTranslation();
  const programId = PROGRAM_PAGES[program] ? program : DEFAULT_PROGRAM;
  const config = PROGRAM_PAGES[programId];
  // Textes propres au programme (pfePack.* ou summerCamp.*) ; les libellés du formulaire restent partagés dans pfePack.*.
  const pt = (key) => t(`${config.textNamespace}.${key}`);
  // Titre et description propres au programme (pfePack.* ou summerCamp.*).
  useDocumentMeta({ title: pt("seoTitle"), description: pt("seoDescription") });
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formData, setFormData] = useState(createInitialFormData);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [formStep, setFormStep] = useState("details");
  const [appointmentDate, setAppointmentDate] = useState("");
  const [appointmentTime, setAppointmentTime] = useState("");
  const [appointmentRequested, setAppointmentRequested] = useState(false);
  const [formations, setFormations] = useState([]);
  const [formationsError, setFormationsError] = useState(false);
  const [formationsLoaded, setFormationsLoaded] = useState(false);
  const [formationsRetryCount, setFormationsRetryCount] = useState(0);
  // Option « Autre » : l'étudiant écrit lui-même une technologie absente de la liste.
  const [otherTechSelected, setOtherTechSelected] = useState(false);
  const [otherTechnology, setOtherTechnology] = useState("");
  // Témoignages vidéo : `null` tant que la liste gérée par l'admin n'a pas répondu.
  const [testimonialItems, setTestimonialItems] = useState(() => (config.adminTestimonials ? null : getFallbackTestimonials(config)));
  const captcha = useRecaptchaCheckbox();
  const today = new Date();
  const appointmentMinDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const appointmentTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";

  const technologyOptions = [...new Set([
    ...FEATURED_TECHNOLOGIES,
    ...formations.map((formation) => formation.title?.trim()).filter(Boolean),
  ])].sort((a, b) => a.localeCompare(b));
  const otherTechnologies = otherTechSelected ? splitTechnologies(otherTechnology) : [];
  const selectedTechnologyCount = new Set([...formData.technologies, ...otherTechnologies]).size;

  useEffect(() => {
    let active = true;
    formationsService.getAll()
      .then(({ data }) => {
        if (active) {
          setFormations(Array.isArray(data) ? data : []);
          setFormationsLoaded(true);
        }
      })
      .catch((error) => {
        console.error(`Failed to load trainings for the ${programId} page`, error);
        if (active) {
          setFormationsError(true);
          setFormationsLoaded(true);
        }
      });
    return () => { active = false; };
  }, [programId, formationsRetryCount]);

  // Même source que la page d'accueil (vidéos gérées depuis le dashboard admin) ;
  // les vidéos fixes de constants/testimonials.js ne servent qu'en cas d'échec de la requête.
  useEffect(() => {
    if (!config.adminTestimonials) return undefined;
    let active = true;
    settingsService.get()
      .then(({ data }) => {
        if (active) setTestimonialItems(Array.isArray(data?.testimonialVideos) ? data.testimonialVideos.map(toTestimonialItem) : []);
      })
      .catch((error) => {
        console.error(`Failed to load testimonial videos for the ${programId} page`, error);
        if (active) setTestimonialItems(getFallbackTestimonials(config));
      });
    return () => { active = false; };
  }, [config, programId]);

  const openForm = () => {
    setFormError("");
    setFormStep("details");
    setAppointmentRequested(false);
    captcha.reset();
    setIsFormOpen(true);
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
  };

  const toggleTechnology = (technology) => {
    setFormData((current) => ({
      ...current,
      technologies: current.technologies.includes(technology)
        ? current.technologies.filter((item) => item !== technology)
        : current.technologies.length < 20 ? [...current.technologies, technology] : current.technologies,
    }));
  };

  const continueToAppointment = (event) => {
    event.preventDefault();
    if (!formData.fullName.trim() || !formData.phone.trim()) {
      setFormError(t("pfePack.requiredContactError"));
      return;
    }
    setFormError("");
    setFormStep("appointment");
  };

  const handleSubmit = async (event, skipAppointment = false) => {
    event?.preventDefault();
    let proposedAppointment;
    if (!skipAppointment) {
      proposedAppointment = new Date(`${appointmentDate}T${appointmentTime}`);
      if (!appointmentDate || !appointmentTime || !Number.isFinite(proposedAppointment.getTime())) {
        setFormError(t("pfePack.appointmentRequired"));
        return;
      }
      if (!isFutureAppointment(proposedAppointment)) {
        setFormError(t("pfePack.appointmentPast"));
        return;
      }
      if (!appointmentTimeZone) {
        setFormError(t("pfePack.timezoneError"));
        return;
      }
    }
    const technologies = [...new Set([...formData.technologies, ...otherTechnologies]
      .map((technology) => technology.trim())
      .filter(Boolean))];
    const preferredLocation = formData.locationMode === "remote"
      ? ""
      : formData.preferredLocation === "other"
        ? formData.customLocation.trim()
        : formData.preferredLocation;
    if (!skipAppointment && captcha.missing) {
      setFormError(t("captcha.required"));
      return;
    }
    setSubmitting(true);
    setFormError("");
    try {
      await pfePackService.register({
        ...formData,
        fullName: formData.fullName.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim(),
        university: formData.university.trim(),
        city: formData.city.trim(),
        technologies,
        preferredLocation,
        ...(skipAppointment && { skipAppointment: true }),
        ...(!skipAppointment && {
          appointmentAt: proposedAppointment.toISOString(),
          appointmentTimeZone,
        }),
        program: programId,
      }, captcha.requestConfig);
      setAppointmentRequested(!skipAppointment);
      setFormStep("success");
      setFormData(createInitialFormData());
      setAppointmentDate("");
      setAppointmentTime("");
      setOtherTechSelected(false);
      setOtherTechnology("");
    } catch (error) {
      setFormError(error.response?.data?.message || t("pfePack.formError"));
    } finally {
      setSubmitting(false);
      captcha.reset();
    }
  };

  // Un carrousel par groupe ; un groupe sans vidéo n'est pas affiché.
  const testimonialsLoading = testimonialItems === null;
  const testimonialGroups = testimonialsLoading ? [] : config.testimonialGroups
    .map((group) => ({ ...group, items: testimonialItems.filter((item) => item.category === group.category) }))
    .filter((group) => group.items.length > 0);
  const hasTestimonials = testimonialsLoading || testimonialGroups.length > 0;

  return (
    <main className="pfe-page">
      <SiteNavbar />
      <section className="pfe-hero">
        <div className="pfe-container pfe-hero__grid">
          <div className="pfe-hero__content">
            <span className="pfe-eyebrow"><Code2 size={16} aria-hidden="true" /> {pt("eyebrow")}</span>
            <h1>{pt("heroTitle")}</h1>
            <p>{pt("heroDescription")}</p>
            <div className="pfe-hero__actions">
              <button type="button" className="pfe-button pfe-button--primary" onClick={openForm}>
                {t("pfePack.register")} <ArrowRight size={18} aria-hidden="true" />
              </button>
              {hasTestimonials && <a className="pfe-button pfe-button--secondary" href={`#${config.testimonialsId}`}>
                {t("pfePack.watchTestimonials")}
              </a>}
            </div>
            <p className="pfe-hero__notice"><CheckCircle2 size={17} aria-hidden="true" /> {t("pfePack.independentNotice")}</p>
          </div>
          <div className="pfe-hero__visual" aria-hidden="true">
            <div className="pfe-code-card">
              <div className="pfe-code-card__header">
                <div className="pfe-code-card__dots"><i /><i /><i /></div>
                <div className="pfe-code-card__tab"><span>JS</span> {config.code.file}</div>
              </div>
              <div className="pfe-code-card__code">
                <p><span className="pfe-code-card__number">01</span><span className="pfe-code-card__comment">// {config.code.banner}</span></p>
                <p><span className="pfe-code-card__number">02</span></p>
                <p><span className="pfe-code-card__number">03</span><span className="pfe-code-card__line"><b>if</b> ({config.code.condition}) &#123;</span></p>
                <p><span className="pfe-code-card__number">04</span><span className="pfe-code-card__line pfe-code-card__line--indent">console.log(<em><FileText /> {pt("codeSuccess")}</em>);</span></p>
                <p><span className="pfe-code-card__number">05</span><span className="pfe-code-card__line pfe-code-card__line--indent">console.log(<strong><Trophy /> {pt("codeExcellent")}</strong>);</span></p>
                <p><span className="pfe-code-card__number">06</span><span className="pfe-code-card__line">&#125; <b>else</b> <i>// {pt("codeNoTopic")}</i></span></p>
                <p><span className="pfe-code-card__number">07</span><span className="pfe-code-card__line pfe-code-card__line--indent">console.log(<em><FileText /> {pt("codeSuccess")}</em>);</span></p>
                <p><span className="pfe-code-card__number">08</span><span className="pfe-code-card__line pfe-code-card__line--indent">console.log(<strong><Trophy /> {pt("codeExcellent")}</strong>);</span></p>
                <p><span className="pfe-code-card__number">09</span><span className="pfe-code-card__line">&#125;</span></p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <FormationCurriculumSection
        formations={formations}
        loadState={!formationsLoaded ? "loading" : formationsError ? "error" : "ready"}
        onRetry={() => {
          setFormationsError(false);
          setFormationsLoaded(false);
          setFormationsRetryCount((count) => count + 1);
        }}
        className="pfe-section"
        contentClassName="pfe-container"
      />

      <PricingPlansSection
        planKeys={["online", "onsite"]}
        showTitle
        className="pfe-section"
        containerClassName="pfe-container"
      />

      {hasTestimonials && <section className="pfe-section pfe-testimonials" id={config.testimonialsId} aria-busy={testimonialsLoading}>
        <div className="pfe-container">
          {testimonialsLoading
            ? <div className="pfe-testimonials__loading" role="status">
              <span className="pfe-sr-only">{t("common.loading")}</span>
              {[0, 1, 2, 3].map((index) => <span className="pfe-testimonials__placeholder" key={index} aria-hidden="true" />)}
            </div>
            : testimonialGroups.map((group, index) => (
              <div className="pfe-testimonials__group" key={group.category}>
                <div className="pfe-section__heading">
                  <h2>{t(group.titleKey)}</h2>
                  <p>{t(group.subtitleKey)}</p>
                </div>
                <VideoTestimonialCarousel
                  items={group.items}
                  hideHeader
                  // Un seul lien « Tous les témoignages », sous le dernier carrousel.
                  ctaLabel={t("pfePack.moreTestimonials")}
                  ctaHref={index === testimonialGroups.length - 1 ? "/testimonials" : undefined}
                />
              </div>
            ))}
        </div>
      </section>}

      <section className="pfe-section pfe-trainings">
        <div className="pfe-container">
          <div className="pfe-section__heading">
            <h2>{t("pfePack.trainingsTitle")}</h2>
            <p>{pt("trainingsDescription")}</p>
          </div>
          {formationsError ? <p className="pfe-inline-error">{t("pfePack.trainingsError")}</p>
            : formations.length === 0 ? <p className="pfe-inline-empty">{t("pfePack.trainingsEmpty")}</p>
              : <div className="pfe-training-grid">{formations.map((formation) => {
                const image = getFormationImage(formation.slug);
                return (
                  <article className="pfe-training-card" key={formation._id || formation.slug}>
                    <div className="pfe-training-card__media">
                      {image
                        ? <img src={image} alt="" loading="lazy" decoding="async" width="800" height="500" />
                        : <span className="pfe-training-card__fallback"><BookOpen size={28} aria-hidden="true" /></span>}
                    </div>
                    <div className="pfe-training-card__body">
                      <h3>{formation.title}</h3>
                      <p>{formation.description}</p>
                      {formation.slug && <Link to={`/formations/${formation.slug}`}>{t("pfePack.discoverTraining")} <ArrowRight size={16} aria-hidden="true" /></Link>}
                    </div>
                  </article>
                );
              })}</div>}
        </div>
      </section>

      <section className="pfe-cta">
        <div className="pfe-container pfe-cta__inner">
          <div><h2>{pt("ctaTitle")}</h2><p>{pt("ctaDescription")}</p></div>
          <button type="button" className="pfe-button pfe-button--light" onClick={openForm}>{t("pfePack.register")} <ArrowRight size={18} aria-hidden="true" /></button>
        </div>
      </section>

      <a
        className="pfe-whatsapp-float"
        href={buildWhatsAppLink(pt("whatsappPrefill"))}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t("pfePack.whatsappLabel")}
        title={t("pfePack.whatsappLabel")}
      >
        <TbBrandWhatsapp size={30} aria-hidden="true" />
      </a>

      {isFormOpen && <Modal
        title={pt("formTitle")}
        onClose={() => setIsFormOpen(false)}
        maxWidth={formStep === "success" ? 560 : 640}
        className={`pfe-form-modal${formStep === "success" ? " pfe-form-modal--success" : ""}`}
        titleIcon={<span className="pfe-form-modal__title-icon" aria-hidden="true"><GraduationCap size={30} /></span>}
        headerContent={<span className="pfe-form-modal__badge"><Gift size={16} aria-hidden="true" />{t("pfePack.formBadge")}</span>}
      >
        {formStep === "success" ? <div className="pfe-form-success" role="status"><CheckCircle2 size={36} /><h3>{t("pfePack.successTitle")}</h3><p>{appointmentRequested ? pt("successDescription") : t("pfePack.successDescriptionNoAppointment")}</p></div>
          : formStep === "details" ? <form className="pfe-form" onSubmit={continueToAppointment}>
            <p className="pfe-form__notice"><span><CheckCircle2 size={17} aria-hidden="true" /></span>{pt("formNotice")}</p>
            {formError && <p className="pfe-form__error" role="alert">{formError}</p>}
            <div className="pfe-form__grid">
              <label><span><UserRound size={15} /> {t("pfePack.fullName")} <strong className="pfe-form__required-mark" aria-hidden="true">*</strong></span><input name="fullName" value={formData.fullName} onChange={handleChange} maxLength={161} required autoComplete="name" placeholder={t("pfePack.placeholders.fullName")} /></label>
              <label><span><Phone size={15} /> {t("pfePack.phone")} <strong className="pfe-form__required-mark" aria-hidden="true">*</strong></span><input name="phone" type="tel" value={formData.phone} onChange={handleChange} maxLength={32} required autoComplete="tel" placeholder={t("pfePack.placeholders.phone")} /></label>
              <label><span><Mail size={15} /> {t("pfePack.email")}</span><input name="email" type="email" value={formData.email} onChange={handleChange} maxLength={254} autoComplete="email" placeholder={t("pfePack.placeholders.email")} /></label>
              <label><span><University size={15} /> {t("pfePack.university")}</span><input name="university" value={formData.university} onChange={handleChange} maxLength={160} autoComplete="organization" placeholder={t("pfePack.placeholders.university")} /></label>
              <label><span><MapPin size={15} /> {t("pfePack.city")}</span><input name="city" value={formData.city} onChange={handleChange} maxLength={100} autoComplete="address-level2" placeholder={t("pfePack.placeholders.city")} /></label>
              <div className="pfe-form__wide pfe-form__technology-field">
                <span className="pfe-form__field-label"><Code2 size={16} aria-hidden="true" /> {t("pfePack.technologies")}</span>
                <p className="pfe-form__tech-description">{pt("technologyInstructions")}</p>
                <div className="pfe-tech-picker__options" role="group" aria-label={t("pfePack.technologies")}>
                  {technologyOptions.map((technology) => {
                    const selected = formData.technologies.includes(technology);
                    return <button type="button" role="checkbox" aria-checked={selected} className={`pfe-tech-option${selected ? " is-selected" : ""}`} key={technology} onClick={() => toggleTechnology(technology)} disabled={!selected && formData.technologies.length >= 20}>
                      <span className="pfe-tech-option__check">{selected && <CheckCircle2 size={15} />}</span>{technology}
                    </button>;
                  })}
                  <button type="button" role="checkbox" aria-checked={otherTechSelected} aria-expanded={otherTechSelected} className={`pfe-tech-option pfe-tech-option--other${otherTechSelected ? " is-selected" : ""}`} onClick={() => setOtherTechSelected((selected) => !selected)}>
                    <span className="pfe-tech-option__check">{otherTechSelected && <CheckCircle2 size={15} />}</span>{t("pfePack.otherTechnology")}
                  </button>
                  {otherTechSelected && <input
                    className="pfe-tech-other-input"
                    value={otherTechnology}
                    onChange={(event) => setOtherTechnology(event.target.value)}
                    maxLength={160}
                    autoFocus
                    aria-label={t("pfePack.otherTechnology")}
                    aria-describedby="pfe-other-technology-hint"
                    placeholder={t("pfePack.placeholders.otherTechnology")}
                  />}
                  {otherTechSelected && <p className="pfe-tech-other-hint" id="pfe-other-technology-hint">{t("pfePack.otherTechnologyHint")}</p>}
                  {otherTechnologies.length > 0 && <div className="pfe-tech-other-chips" aria-live="polite">
                    {otherTechnologies.map((technology) => <span key={technology}>{technology}</span>)}
                  </div>}
                </div>
                {selectedTechnologyCount > 0 && <span className="pfe-form__field-hint">{t("pfePack.technologyMinimum", { count: selectedTechnologyCount })}</span>}
                {formationsError && <span className="pfe-form__offers-status" role="status">{t("pfePack.technologiesLoadError")}</span>}
              </div>
              <div className="pfe-form__wide pfe-location-field">
                <span className="pfe-form__field-label"><MapPin size={16} aria-hidden="true" /> {t("pfePack.locationHeading")}</span>
                <div className="pfe-location-options">
                  <button type="button" aria-pressed={formData.locationMode === "remote"} className={`pfe-location-card${formData.locationMode === "remote" ? " is-selected" : ""}`} onClick={() => setFormData((current) => ({ ...current, locationMode: "remote", preferredLocation: "", customLocation: "" }))}>
                    <Monitor size={22} aria-hidden="true" /><span><strong>{t("pfePack.remote")}</strong><small>{t("pfePack.remoteDescription")}</small></span>
                  </button>
                  <div className={`pfe-location-card pfe-location-card--onsite${formData.locationMode === "onsite" ? " is-selected" : ""}`}>
                    <Building2 size={22} aria-hidden="true" />
                    <span><strong>{t("pfePack.onsite")}</strong><small>{t("pfePack.onsiteDescription")}</small></span>
                    <select aria-label={t("pfePack.chooseLocation")} value={formData.preferredLocation === "other" ? "other" : formData.preferredLocation} onChange={(event) => setFormData((current) => ({ ...current, locationMode: "onsite", preferredLocation: event.target.value, customLocation: event.target.value === "other" ? current.customLocation : "" }))}>
                      <option value="">{t("pfePack.chooseLocation")}</option>
                      <option value={t("pfePack.locationLac1")}>{t("pfePack.locationLac1")}</option>
                      <option value={t("pfePack.locationSahloul")}>{t("pfePack.locationSahloul")}</option>
                      <option value={t("pfePack.locationFirq")}>{t("pfePack.locationFirq")}</option>
                      <option value="other">{t("pfePack.locationOther")}</option>
                    </select>
                  </div>
                </div>
                {formData.locationMode === "onsite" && formData.preferredLocation === "other" && <input className="pfe-location-custom" value={formData.customLocation} onChange={(event) => setFormData((current) => ({ ...current, customLocation: event.target.value }))} maxLength={200} aria-label={t("pfePack.locationHeading")} placeholder={t("pfePack.placeholders.customLocation")} />}
              </div>
            </div>
            <label className="pfe-form__contact">
              <input
                type="checkbox"
                name="consentConfirmed"
                checked={formData.consentConfirmed}
                onChange={(event) => setFormData((current) => ({ ...current, consentConfirmed: event.target.checked }))}
                required
              />
              <span>{t("pfePack.contactInstruction")} <strong className="pfe-form__required-mark" aria-hidden="true">*</strong></span>
            </label>
            <div className="pfe-form__actions">
              <button type="button" className="pfe-button pfe-button--secondary" onClick={() => setIsFormOpen(false)}>{t("common.cancel")}</button>
              <button type="submit" className="pfe-button pfe-button--primary">{t("pfePack.continueToAppointment")}</button>
            </div>
          </form> : <form className="pfe-form" onSubmit={handleSubmit}>
            <p className="pfe-form__notice"><span><CheckCircle2 size={17} aria-hidden="true" /></span>{t("pfePack.appointmentDescription")}</p>
            <h3 className="pfe-form__step-title">{t("pfePack.appointmentTitle")}</h3>
            {formError && <p className="pfe-form__error" role="alert">{formError}</p>}
            <div className="pfe-form__grid">
              <label><span><CalendarClock size={15} aria-hidden="true" /> {t("pfePack.appointmentDate")}</span><input type="date" dir="ltr" value={appointmentDate} min={appointmentMinDate} onChange={(event) => setAppointmentDate(event.target.value)} required /></label>
              <label><span><Clock3 size={15} aria-hidden="true" /> {t("pfePack.appointmentTime")}</span><input type="time" dir="ltr" value={appointmentTime} onChange={(event) => setAppointmentTime(event.target.value)} required /></label>
              <p className="pfe-form__timezone">{t("pfePack.appointmentTimezone", { timezone: appointmentTimeZone || t("pfePack.timezoneUnavailable") })}</p>
            </div>
            {captcha.widget}
            <div className="pfe-form__actions">
              <button type="button" className="pfe-button pfe-button--secondary" onClick={() => setIsFormOpen(false)}>{t("common.cancel")}</button>
              <button type="button" className="pfe-button pfe-button--secondary" onClick={() => { setFormError(""); setFormStep("details"); captcha.reset(); }}>{t("pfePack.backToForm")}</button>
              <button type="button" className="pfe-button pfe-button--secondary" onClick={() => handleSubmit(null, true)} disabled={submitting}>{t("pfePack.skipAppointment")}</button>
              <button type="submit" className="pfe-button pfe-button--primary" disabled={submitting}>{submitting ? t("pfePack.submitting") : t("pfePack.confirmAppointment")}</button>
            </div>
          </form>}
      </Modal>}
    </main>
  );
}
