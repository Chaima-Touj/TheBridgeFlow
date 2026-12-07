import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  FiArrowUpRight,
  FiBookOpen,
  FiCheck,
  FiClock,
  FiMail,
  FiMapPin,
  FiMessageCircle,
  FiPhone,
  FiVideo,
  FiWifi,
} from "react-icons/fi";
import SiteNavbar from "../components/common/SiteNavbar.jsx";
import { useDocumentMeta } from "../hooks/useDocumentMeta.js";
import { BRAND_NAME } from "../constants/brand.js";
import { getCategoryForSlug, FORMATION_CATEGORIES } from "../constants/formationCategories.js";
import { formationsService } from "../services/formations.service.js";
import { PHONE_NUMBER } from "../utils/phoneDisplay.jsx";
import { getPricingCountdown } from "../utils/pricingCountdown.js";
import { buildWhatsAppLink } from "../utils/whatsapp.js";
import { buildCurriculumMonths } from "../utils/pricingCurriculum.js";
import "./FormationsPage.css";
import "./PricingPage.css";

const PLANS = [
  { key: "online", featureCount: 6, monthly: 390, pack: 780, standardMonthly: 600, standardPack: 1200, savingMonthly: 210, savingPack: 420 },
  { key: "onsite", featureCount: 6, monthly: 490, pack: 980, standardMonthly: 600, standardPack: 1200, savingMonthly: 110, savingPack: 220 },
  { key: "recordings", featureCount: 4, monthly: 150, pack: 300, standardMonthly: null, standardPack: null, savingMonthly: null, savingPack: null },
];

const COMPARISON_ROWS = [
  { key: "liveTraining", values: ["googleMeet", "inPerson", "replayOnly"] },
  { key: "supervision", values: ["live", "liveInPerson", "recorded"] },
  { key: "platform", values: ["included", "included", "messaging"] },
  { key: "workspace", values: ["notIncluded", "included", "notIncluded"] },
  { key: "internship", values: ["included", "enhanced", "notIncluded"] },
  { key: "certificate", values: ["included", "included", "notIncluded"] },
];

const HUB_KEYS = ["locationFirq", "locationLac1", "locationSahloul"];

function PriceAmount({ amount, currency, period }) {
  return (
    <bdi className="pr-price-amount" dir="ltr">
      {amount} {currency} <span>{period}</span>
    </bdi>
  );
}

function SavingLabel({ amount, currency, prefix, suffix }) {
  if (amount === null) return null;
  return (
    <span className="pr-saving-label">
      {prefix} <bdi dir="ltr">{amount} {currency}</bdi>{suffix ? ` ${suffix}` : ""}
    </span>
  );
}

function CurriculumPanel({ formation, t }) {
  const categoryKey = getCategoryForSlug(formation.slug);
  const category = FORMATION_CATEGORIES.find((item) => item.key === categoryKey);
  const months = buildCurriculumMonths(formation.weeks);

  return (
    <section className="pr-curriculum-card" aria-label={formation.title}>
      <header className="pr-curriculum-card__header">
        <div className="pr-curriculum-card__title">
          {category && <span className="pr-category">{t(category.labelKey)}</span>}
          <h3>{formation.title}</h3>
          <span className="pr-program-pill"><FiBookOpen aria-hidden="true" /> {t("tarifs.curriculum.programPill")}</span>
        </div>
        <div className="pr-curriculum-card__meta">
          <span><FiClock aria-hidden="true" /> {formation.duration}</span>
          <Link to={`/formations/${encodeURIComponent(formation.slug)}`}>
            {t("tarifs.curriculum.fullProgram")} <FiArrowUpRight aria-hidden="true" />
          </Link>
        </div>
      </header>

      {months.length ? (
        <div className="pr-month-grid">
          {months.map(({ month, phase, weeks }) => (
            <section className="pr-month" key={month} aria-label={t("tarifs.curriculum.month", { number: month })}>
              <h4>
                {phase
                  ? t("tarifs.curriculum.monthWithPhase", { number: month, phase })
                  : t("tarifs.curriculum.month", { number: month })}
              </h4>
              <ul>
                {weeks.map((week) => (
                  <li key={week.week}>
                    {week.content || <span className="pr-visually-hidden">{t("tarifs.curriculum.contentUnavailable")}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="pr-curriculum-empty">{t("tarifs.curriculum.noWeeks")}</p>
      )}
    </section>
  );
}

function ComparisonValue({ value, t }) {
  if (value === "notIncluded") {
    return <span className="pr-comparison-dash" aria-label={t("tarifs.comparison.notIncluded")}>—</span>;
  }
  const hasCheck = ["included", "enhanced", "live", "liveInPerson"].includes(value);
  return (
    <span className={`pr-comparison-value${hasCheck ? " is-included" : ""}`}>
      {hasCheck && <FiCheck aria-hidden="true" />}
      {t(`tarifs.comparison.values.${value}`)}
    </span>
  );
}

export default function PricingPage() {
  const { t, i18n } = useTranslation();
  const [billing, setBilling] = useState("monthly");
  const [formations, setFormations] = useState([]);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [loadState, setLoadState] = useState("loading");
  const [retryCount, setRetryCount] = useState(0);
  const [promoCountdown, setPromoCountdown] = useState(getPricingCountdown);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setPromoCountdown(getPricingCountdown());
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  useDocumentMeta({
    title: `Tarifs — ${BRAND_NAME}`,
    description: "Découvrez nos formules de formation : présentiel, en ligne ou accès aux enregistrements. Choisissez celle qui vous correspond.",
  });

  useEffect(() => {
    let active = true;
    formationsService.getAll()
      .then(({ data }) => {
        if (!Array.isArray(data)) {
          throw new TypeError("La réponse des formations doit être une liste.");
        }
        if (!active) return;
        setFormations(data);
        setSelectedSlug((current) => (
          data.some((formation) => formation.slug === current) ? current : data[0]?.slug || ""
        ));
        setLoadState("ready");
      })
      .catch((error) => {
        console.error("Erreur lors du chargement du programme des formations.", error);
        if (active) setLoadState("error");
      });

    return () => { active = false; };
  }, [retryCount]);

  const selectedFormation = formations.find((formation) => formation.slug === selectedSlug);
  const currency = t("tarifs.currency");
  const period = billing === "monthly" ? t("tarifs.perMonth") : t("tarifs.perTwoMonths");
  const isRtl = i18n.dir(i18n.resolvedLanguage || i18n.language) === "rtl";
  const phoneHref = `tel:${PHONE_NUMBER.replace(/\s/g, "")}`;

  const handleFormationTabKeyDown = (event, index) => {
    const direction = isRtl ? -1 : 1;
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? formations.length - 1
        : event.key === "ArrowRight"
          ? (index + direction + formations.length) % formations.length
          : event.key === "ArrowLeft"
            ? (index - direction + formations.length) % formations.length
            : null;
    if (nextIndex === null) return;

    event.preventDefault();
    const formation = formations[nextIndex];
    setSelectedSlug(formation.slug);
    event.currentTarget.parentElement?.querySelectorAll('[role="tab"]')[nextIndex]?.focus();
  };

  return (
    <div className="fp-page pr-page">
      <SiteNavbar />

      <section className="fp-hero pr-hero">
        <div className="fp-hero__inner">
          <h1 className="fp-hero__title">{t("tarifs.title")}</h1>
          <p className="fp-hero__subtitle">{t("tarifs.subtitle")}</p>
        </div>
      </section>

      <main className="pr-main">
        <section className="pr-pricing" aria-labelledby="pr-pricing-title">
          <h2 id="pr-pricing-title" className="pr-visually-hidden">{t("tarifs.title")}</h2>
          <fieldset className="pr-billing">
            <legend className="pr-visually-hidden">{t("tarifs.billing.label")}</legend>
            <label className={billing === "monthly" ? "is-selected" : ""}>
              <input
                type="radio"
                name="tarifs-billing"
                value="monthly"
                checked={billing === "monthly"}
                onChange={() => setBilling("monthly")}
              />
              <span>{t("tarifs.billing.monthly")}</span>
            </label>
            <label className={billing === "pack" ? "is-selected" : ""}>
              <input
                type="radio"
                name="tarifs-billing"
                value="pack"
                checked={billing === "pack"}
                onChange={() => setBilling("pack")}
              />
              <span>{t("tarifs.billing.pack")}</span>
              <small>
                {t("tarifs.billing.packSavingsPrefix")} <bdi dir="ltr">420 {currency}</bdi>
              </small>
            </label>
          </fieldset>

          <p className="pr-promo-note">
            <span aria-hidden="true">🔥</span> {t("tarifs.promoNotePrefix")}{" "}
            <bdi dir="ltr">600 {currency}{t("tarifs.perMonth")}</bdi>
          </p>

          <div className="pr-countdown">
            <h3 id="pr-countdown-title" className="pr-countdown__title">
              <FiClock aria-hidden="true" />
              {t("tarifs.countdown.title")}
            </h3>
            <div
              className="pr-countdown__units"
              role="timer"
              aria-live="off"
              aria-labelledby="pr-countdown-title"
              dir="ltr"
            >
              {[
                ["days", promoCountdown.days],
                ["hours", promoCountdown.hours],
                ["minutes", promoCountdown.minutes],
                ["seconds", promoCountdown.seconds],
              ].map(([unit, value]) => (
                <div className="pr-countdown__unit" key={unit}>
                  <span className="pr-countdown__value">{String(value).padStart(2, "0")}</span>
                  <span className="pr-countdown__label" dir="auto">{t(`tarifs.countdown.${unit}`)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="pr-grid">
            {PLANS.map((plan) => {
              const isPack = billing === "pack";
              const price = isPack ? plan.pack : plan.monthly;
              const standard = isPack ? plan.standardPack : plan.standardMonthly;
              const savings = isPack ? plan.savingPack : plan.savingMonthly;
              const features = Array.from(
                { length: plan.featureCount },
                (_, index) => t(`tarifs.${plan.key}.feature${index + 1}`),
              );

              return (
                <article
                  key={plan.key}
                  className={`pr-card${plan.key === "onsite" ? " pr-card--highlight" : ""}`}
                >
                  {plan.key === "onsite" && <span className="pr-card__badge">{t("tarifs.popularBadge")}</span>}
                  <div className="pr-card__heading">
                    <span className={`pr-plan-tag pr-plan-tag--${plan.key}`}>
                      {plan.key === "online" ? <FiWifi aria-hidden="true" /> : plan.key === "recordings" ? <FiVideo aria-hidden="true" /> : <FiMapPin aria-hidden="true" />}
                      {t(`tarifs.${plan.key}.tag`)}
                    </span>
                    <span className={`pr-discount${plan.key === "recordings" ? " pr-discount--neutral" : ""}`}>
                      {t(`tarifs.${plan.key}.discount`)}
                    </span>
                  </div>

                  <h3 className="pr-card__name">{t(`tarifs.${plan.key}.name`)}</h3>
                  {plan.key === "recordings" && <p className="pr-recordings-label">{t("tarifs.recordings.replayTitle")}</p>}

                  <div className="pr-card__price">
                    {standard !== null && (
                      <del>
                        <span className="pr-visually-hidden">{t("tarifs.price.standard")}</span>
                        <PriceAmount amount={standard} currency={currency} period={period} />
                      </del>
                    )}
                    <div className="pr-card__price-current">
                      <PriceAmount amount={price} currency={currency} period={period} />
                      {savings !== null && (
                        <SavingLabel
                          amount={savings}
                          currency={currency}
                          prefix={t("tarifs.savingsPrefix")}
                          suffix={t(isPack ? "tarifs.savingsPackSuffix" : "tarifs.savingsMonthlySuffix")}
                        />
                      )}
                    </div>
                  </div>

                  <p className="pr-card__desc">{t(`tarifs.${plan.key}.desc`)}</p>

                  <div className="pr-card__facts">
                    <div>
                      <small>{t(`tarifs.${plan.key}.factOneLabel`)}</small>
                      <strong>{t(`tarifs.${plan.key}.factOne`)}</strong>
                    </div>
                    <div>
                      <small>{t(`tarifs.${plan.key}.factTwoLabel`)}</small>
                      <strong>{t(`tarifs.${plan.key}.factTwo`)}</strong>
                    </div>
                  </div>

                  <ul className="pr-card__features">
                    {features.map((feature, index) => (
                      <li key={`${plan.key}-${index}`}>
                        <FiCheck aria-hidden="true" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <a
                    href={buildWhatsAppLink(t("tarifs.whatsappReservationPrefill", {
                      plan: t(`tarifs.${plan.key}.name`),
                    }))}
                    className={`pr-card__cta${plan.key === "onsite" ? " is-primary" : ""}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("tarifs.reserveOnWhatsapp")} <FiMessageCircle aria-hidden="true" />
                  </a>
                </article>
              );
            })}
          </div>
        </section>

        <section className="pr-weekly" aria-labelledby="pr-weekly-title">
          <div className="pr-weekly__copy">
            <span className="pr-eyebrow">{t("tarifs.weekly.badge")}</span>
            <h2 id="pr-weekly-title">{t("tarifs.weekly.title")}</h2>
            <p>{t("tarifs.weekly.description")}</p>
          </div>
          <div className="pr-weekly__rhythms">
            <article className="pr-rhythm-card">
              <span className="pr-rhythm-card__icon"><FiWifi aria-hidden="true" /></span>
              <div>
                <h3>{t("tarifs.weekly.trainingTitle")}</h3>
                <p>{t("tarifs.weekly.trainingText")}</p>
              </div>
            </article>
            <article className="pr-rhythm-card pr-rhythm-card--supervision">
              <span className="pr-rhythm-card__icon"><FiMessageCircle aria-hidden="true" /></span>
              <div>
                <h3>{t("tarifs.weekly.supervisionTitle")}</h3>
                <p>{t("tarifs.weekly.supervisionText")}</p>
              </div>
            </article>
          </div>
          <div className="pr-hubs">
            <span className="pr-hubs__label"><FiMapPin aria-hidden="true" /> {t("tarifs.weekly.hubsLabel")}</span>
            <ul>
              {HUB_KEYS.map((key) => <li key={key}>{t(`landing.${key}`)}</li>)}
            </ul>
          </div>
        </section>

        <section className="pr-curriculum" aria-labelledby="pr-curriculum-title">
          <div className="pr-section-heading">
            <span className="pr-eyebrow">
              {t("tarifs.curriculum.available", { count: formations.length })}
            </span>
            <h2 id="pr-curriculum-title">{t("tarifs.curriculum.title")}</h2>
            <p>{t("tarifs.curriculum.description")}</p>
          </div>

          {formations.length > 0 && (
            <div className="pr-formation-tabs" role="tablist" aria-label={t("tarifs.curriculum.selectFormation")}>
              {formations.map((formation, index) => (
                <button
                  key={formation._id || formation.slug}
                  id={`pr-tab-${formation.slug}`}
                  type="button"
                  role="tab"
                  aria-selected={formation.slug === selectedSlug}
                  aria-controls={`pr-panel-${formation.slug}`}
                  tabIndex={formation.slug === selectedSlug ? 0 : -1}
                  onClick={() => setSelectedSlug(formation.slug)}
                  onKeyDown={(event) => handleFormationTabKeyDown(event, index)}
                >
                  {formation.title}
                </button>
              ))}
            </div>
          )}

          {loadState === "loading" && (
            <div className="pr-curriculum-skeleton" aria-busy="true" aria-label={t("tarifs.curriculum.loading")}>
              <span /><span /><span />
            </div>
          )}
          {loadState === "error" && (
            <div className="pr-curriculum-error" role="alert">
              <p>{t("tarifs.curriculum.loadError")}</p>
              <button
                type="button"
                onClick={() => {
                  setLoadState("loading");
                  setRetryCount((count) => count + 1);
                }}
              >
                {t("tarifs.curriculum.retry")}
              </button>
            </div>
          )}
          {loadState === "ready" && formations.length === 0 && (
            <p className="pr-curriculum-empty">{t("tarifs.curriculum.empty")}</p>
          )}
          {loadState === "ready" && selectedFormation && (
            <div
              id={`pr-panel-${selectedFormation.slug}`}
              role="tabpanel"
              aria-labelledby={`pr-tab-${selectedFormation.slug}`}
              tabIndex="0"
            >
              <CurriculumPanel formation={selectedFormation} t={t} />
            </div>
          )}
        </section>

        <section className="pr-comparison" aria-labelledby="pr-comparison-title">
          <div className="pr-section-heading">
            <span className="pr-eyebrow">{t("tarifs.comparison.badge")}</span>
            <h2 id="pr-comparison-title">{t("tarifs.comparison.title")}</h2>
          </div>
          <div className="pr-table-scroll" role="region" aria-label={t("tarifs.comparison.tableLabel")} tabIndex="0">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t("tarifs.comparison.featureHeading")}</th>
                  {PLANS.map((plan) => (
                    <th scope="col" key={plan.key} className={plan.key === "onsite" ? "is-highlighted" : ""}>
                      <strong>{t(`tarifs.${plan.key}.name`)}</strong>
                      <PriceAmount
                        amount={billing === "pack" ? plan.pack : plan.monthly}
                        currency={currency}
                        period={period}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{t(`tarifs.comparison.features.${row.key}`)}</th>
                    {row.values.map((value, index) => (
                      <td className={index === 1 ? "is-highlighted" : ""} key={`${row.key}-${index}`}>
                        <ComparisonValue value={value} t={t} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="pr-final-cta" aria-labelledby="pr-final-title">
          <div className="pr-final-cta__copy">
            <span className="pr-final-cta__eyebrow">{t("tarifs.final.badge")}</span>
            <h2 id="pr-final-title">{t("tarifs.final.title")}</h2>
            <p>{t("tarifs.final.description")}</p>
          </div>
          <div className="pr-final-cta__actions">
            <Link to="/register" className="pr-final-cta__register">
              {t("tarifs.final.register")} <FiArrowUpRight aria-hidden="true" />
            </Link>
            <a href={buildWhatsAppLink(t("tarifs.final.whatsappPrefill"))} target="_blank" rel="noopener noreferrer">
              <FiMessageCircle aria-hidden="true" /> {t("tarifs.final.whatsapp")}
            </a>
            <a href={phoneHref} dir="ltr" aria-label={t("tarifs.final.phoneAria", { phone: PHONE_NUMBER })}>
              <FiPhone aria-hidden="true" /> {PHONE_NUMBER}
            </a>
            <a href="mailto:contact@9antra.tn">
              <FiMail aria-hidden="true" /> contact@9antra.tn
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
