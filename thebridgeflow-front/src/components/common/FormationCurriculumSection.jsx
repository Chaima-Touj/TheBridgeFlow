import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiArrowUpRight, FiBookOpen, FiClock } from "react-icons/fi";
import { getCategoryForSlug, FORMATION_CATEGORIES } from "../../constants/formationCategories.js";
import { buildCurriculumMonths } from "../../utils/pricingCurriculum.js";
import "./FormationCurriculumSection.css";

function CurriculumPanel({ formation, t }) {
  const categoryKey = getCategoryForSlug(formation.slug);
  const category = FORMATION_CATEGORIES.find((item) => item.key === categoryKey);
  const months = buildCurriculumMonths(formation.weeks);

  return (
    <Link
      className="pr-curriculum-card"
      to={`/formations/${encodeURIComponent(formation.slug)}`}
      aria-label={`${t("tarifs.curriculum.fullProgram")}: ${formation.title}`}
    >
      <header className="pr-curriculum-card__header">
        <div className="pr-curriculum-card__title">
          {category && <span className="pr-category">{t(category.labelKey)}</span>}
          <h3>{formation.title}</h3>
          <span className="pr-program-pill"><FiBookOpen aria-hidden="true" /> {t("tarifs.curriculum.programPill")}</span>
        </div>
        <div className="pr-curriculum-card__meta">
          <span><FiClock aria-hidden="true" /> {formation.duration}</span>
          <span className="pr-curriculum-card__full-program">
            {t("tarifs.curriculum.fullProgram")} <FiArrowUpRight aria-hidden="true" />
          </span>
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
    </Link>
  );
}

export default function FormationCurriculumSection({
  formations,
  loadState = "ready",
  onRetry,
  className = "",
  contentClassName = "",
}) {
  const { t, i18n } = useTranslation();
  const [selectedSlug, setSelectedSlug] = useState("");

  const activeSlug = formations.some((formation) => formation.slug === selectedSlug)
    ? selectedSlug
    : formations[0]?.slug || "";
  const selectedFormation = formations.find((formation) => formation.slug === activeSlug);
  const handleFormationTabKeyDown = (event, index) => {
    const direction = i18n.dir(i18n.resolvedLanguage || i18n.language) === "rtl" ? -1 : 1;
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
    <section className={`pr-curriculum ${className}`.trim()} aria-labelledby="pr-curriculum-title">
      <div className={contentClassName || undefined}>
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
                aria-selected={formation.slug === activeSlug}
                aria-controls={`pr-panel-${formation.slug}`}
                tabIndex={formation.slug === activeSlug ? 0 : -1}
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
            {onRetry && <button type="button" onClick={onRetry}>{t("tarifs.curriculum.retry")}</button>}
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
      </div>
    </section>
  );
}
