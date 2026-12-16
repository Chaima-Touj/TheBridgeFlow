import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FiCheck,
  FiClock,
  FiMapPin,
  FiMessageCircle,
  FiVideo,
  FiWifi,
} from "react-icons/fi";
import { PRICING_PLANS } from "../../constants/pricingPlans.js";
import { getPricingCountdown } from "../../utils/pricingCountdown.js";
import { buildWhatsAppLink } from "../../utils/whatsapp.js";
import "../../pages/PricingPage.css";

export function PriceAmount({ amount, currency, period }) {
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

export default function PricingPlansSection({
  planKeys = PRICING_PLANS.map(({ key }) => key),
  showTitle = false,
  className = "",
  containerClassName = "",
}) {
  const { t } = useTranslation();
  const [promoCountdown, setPromoCountdown] = useState(getPricingCountdown);
  const plans = PRICING_PLANS.filter(({ key }) => planKeys.includes(key));
  const currency = t("tarifs.currency");
  const period = t("tarifs.perMonth");

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setPromoCountdown(getPricingCountdown());
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <div className={containerClassName || undefined}>
      <section
        className={`pr-pricing ${className}`.trim()}
        aria-labelledby="pr-pricing-title"
      >
        <h2 id="pr-pricing-title" className={showTitle ? "pr-pricing__title" : "pr-visually-hidden"}>
          {t("tarifs.title")}
        </h2>
        <p className="pr-promo-note">
          <span aria-hidden="true">🔥</span> {t("tarifs.promoNotePrefix")}{" "}
          <bdi dir="ltr">600 {currency}{period}</bdi>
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

        <div className={`pr-grid${plans.length === 2 ? " pr-grid--two" : ""}`}>
          {plans.map((plan) => {
            const { monthly: price, standardMonthly: standard, savingMonthly: savings } = plan;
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
                        suffix={t("tarifs.savingsMonthlySuffix")}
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
    </div>
  );
}
