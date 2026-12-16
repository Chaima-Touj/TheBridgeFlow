import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  FiArrowUpRight,
  FiCheck,
  FiMapPin,
  FiMail,
  FiMessageCircle,
  FiPhone,
  FiWifi,
} from "react-icons/fi";
import SiteNavbar from "../components/common/SiteNavbar.jsx";
import PricingPlansSection, { PriceAmount } from "../components/common/PricingPlansSection.jsx";
import { PRICING_PLANS } from "../constants/pricingPlans.js";
import { useDocumentMeta } from "../hooks/useDocumentMeta.js";
import { BRAND_NAME } from "../constants/brand.js";
import { PHONE_NUMBER } from "../utils/phoneDisplay.jsx";
import { buildWhatsAppLink } from "../utils/whatsapp.js";
import "./FormationsPage.css";
import "./PricingPage.css";

const COMPARISON_ROWS = [
  { key: "liveTraining", values: ["googleMeet", "inPerson", "replayOnly"] },
  { key: "supervision", values: ["live", "liveInPerson", "recorded"] },
  { key: "platform", values: ["included", "included", "messaging"] },
  { key: "workspace", values: ["notIncluded", "included", "notIncluded"] },
  { key: "internship", values: ["included", "enhanced", "notIncluded"] },
  { key: "certificate", values: ["included", "included", "notIncluded"] },
];

const HUB_KEYS = ["locationFirq", "locationLac1", "locationSahloul"];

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
  const { t } = useTranslation();

  useDocumentMeta({
    title: `Tarifs — ${BRAND_NAME}`,
    description: "Découvrez nos formules de formation : présentiel, en ligne ou accès aux enregistrements. Choisissez celle qui vous correspond.",
  });

  const currency = t("tarifs.currency");
  const period = t("tarifs.perMonth");
  const phoneHref = `tel:${PHONE_NUMBER.replace(/\s/g, "")}`;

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
        <PricingPlansSection />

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
                  {PRICING_PLANS.map((plan) => (
                    <th scope="col" key={plan.key} className={plan.key === "onsite" ? "is-highlighted" : ""}>
                      <strong>{t(`tarifs.${plan.key}.name`)}</strong>
                      <PriceAmount
                        amount={plan.monthly}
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
