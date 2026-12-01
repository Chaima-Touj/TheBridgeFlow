import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { getConsent, setConsent } from "../../utils/consent.js";
import "./CookieBanner.css";

// Bannière de consentement : Google Analytics ne se charge qu'après
// « Accepter » (voir App.jsx et utils/analytics.js). « Refuser » mémorise le
// choix et rien n'est chargé. Région non modale : la page reste utilisable.
export default function CookieBanner() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(() => getConsent() === null);

  const choose = (value) => {
    setConsent(value);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <section className="cookie-banner" aria-label={t("cookieBanner.title")}>
      <p className="cookie-banner__text">
        {t("cookieBanner.message")}{" "}
        <Link to="/confidentialite" className="cookie-banner__link">{t("cookieBanner.privacyLink")}</Link>
      </p>
      <div className="cookie-banner__actions">
        <button type="button" className="btn btn-outline cookie-banner__btn" onClick={() => choose("refused")}>
          {t("cookieBanner.refuse")}
        </button>
        <button type="button" className="btn btn-primary cookie-banner__btn" onClick={() => choose("accepted")}>
          {t("cookieBanner.accept")}
        </button>
      </div>
    </section>
  );
}
