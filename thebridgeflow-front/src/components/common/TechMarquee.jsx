import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FiPause, FiPlay } from "react-icons/fi";
import { TECH_LOGOS, LANDING_MARQUEE_SLUGS, getTechLogo } from "../../constants/techLogos.js";
import "./TechMarquee.css";

/**
 * Bande de logos technos en défilement infini.
 * - Sans `technologies` (Landing) : affiche la liste statique complète.
 * - Avec `technologies` (FormationDetail) : n'affiche que les technos de
 *   cette formation ; si le tableau est vide, ne rend rien du tout.
 * Défilement arrêté au survol, au focus clavier et par le bouton pause
 * (WCAG 2.2.2) ; la copie de la liste est cachée aux lecteurs d'écran.
 */
export default function TechMarquee({ technologies, title, subtitle }) {
  const { t } = useTranslation();
  const [paused, setPaused] = useState(false);
  const slugs = technologies !== undefined
    ? technologies.filter((slug) => TECH_LOGOS[slug])
    : LANDING_MARQUEE_SLUGS;

  if (slugs.length === 0) return null;

  // Dupliqué une fois pour un loop CSS sans coupure visible (translateX(-50%)).
  const track = [...slugs, ...slugs];
  const toggleLabel = paused ? t("landing.techMarqueePlay") : t("landing.techMarqueePause");

  return (
    <section className="tm-section">
      <div className="tm-section__inner">
        {(title || subtitle) && (
          <div className="tm-header">
            {title && <h2 className="tm-header__title">{title}</h2>}
            {subtitle && <p className="tm-header__sub">{subtitle}</p>}
          </div>
        )}

        <div className={`tm-marquee-wrap${paused ? " is-paused" : ""}`}>
          <div className="tm-marquee">
            <div className="tm-marquee__track">
              {track.map((slug, i) => {
                const logo = getTechLogo(slug);
                if (!logo) return null;
                // Seconde moitié = copie visuelle de la première : ignorée par les lecteurs d'écran.
                const isCopy = i >= slugs.length;
                return (
                  <div className="tm-badge" key={`${slug}-${i}`} title={logo.label} aria-hidden={isCopy ? "true" : undefined}>
                    {logo.type === "image" ? (
                      <img src={logo.source} alt="" className="tm-badge__img" loading="lazy" />
                    ) : (
                      <logo.Comp size={34} color={logo.color} className="tm-badge__icon" aria-hidden="true" />
                    )}
                    <span className="tm-badge__label">{logo.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            className="tm-marquee__toggle"
            onClick={() => setPaused((value) => !value)}
            aria-label={toggleLabel}
            title={toggleLabel}
          >
            {paused ? <FiPlay aria-hidden="true" /> : <FiPause aria-hidden="true" />}
          </button>
        </div>
      </div>
    </section>
  );
}
