import { useState, useEffect } from "react";
import { Link, useParams, useNavigate, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import {
  FiArrowLeft, FiMapPin, FiBriefcase, FiClock,
  FiCalendar, FiCode, FiSend, FiAlertCircle,
} from "react-icons/fi";
import { useLang } from "../context/langContext.js";
import { useAuth } from "../context/AuthContext.jsx";
import SiteNavbar from "../components/common/SiteNavbar.jsx";
import { useFormationsTechMap } from "../hooks/useFormationsTechMap.js";
import { useDocumentMeta, truncateForSEO, NOINDEX_FOLLOW } from "../hooks/useDocumentMeta.js";
import { brandedTitle } from "../utils/seoMeta.js";
import { buildSkillFormationMatcher } from "../utils/techMatch.js";
import { offersService, localizeOffer } from "../services/offers.service.js";
import { usePhoneRequirement } from "../hooks/usePhoneRequirement.jsx";
import { BRAND_NAME } from "../constants/brand.js";
// Boutons « op-btn » partagés avec la liste des offres (avant la feuille de la
// page, comme dans l'ancien bundle unique).
import "./OffersPage.css";
import "./PublicOfferDetail.css";

// ─── Helpers ──────────────────────────────────────────────────────────────────
const LOGO_PALETTES = [
  { bg: "#4F46E5", color: "#fff" },
  { bg: "#0EA5E9", color: "#fff" },
  { bg: "#10B981", color: "#fff" },
  { bg: "#F59E0B", color: "#fff" },
  { bg: "#EF4444", color: "#fff" },
  { bg: "#8B5CF6", color: "#fff" },
  { bg: "#EC4899", color: "#fff" },
  { bg: "#6366F1", color: "#fff" },
];

function logoStyle(name = "") {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return LOGO_PALETTES[Math.abs(h) % LOGO_PALETTES.length];
}

function formatDate(dateStr, lang) {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  const days = Math.floor((Date.now() - date) / 86400000);
  if (days === 0) return { fr: "Aujourd'hui", en: "Today", ar: "اليوم" }[lang] ?? "Today";
  if (days === 1) return { fr: "Hier",         en: "Yesterday", ar: "أمس" }[lang] ?? "Yesterday";
  if (days < 7)  return { fr: `Il y a ${days} j.`, en: `${days}d ago`, ar: `منذ ${days} أيام` }[lang] ?? `${days}d`;
  const localeMap = { fr: "fr-FR", en: "en-US", ar: "ar-TN" };
  return date.toLocaleDateString(localeMap[lang] ?? "fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────
const SkeletonDetail = () => (
  <div className="pod-skeleton" aria-hidden="true">
    <div className="pod-sk-header">
      <div className="pod-sk pod-sk-logo" />
      <div className="pod-sk-hinfo">
        <div className="pod-sk pod-sk-badge" />
        <div className="pod-sk pod-sk-title" />
        <div className="pod-sk pod-sk-sub" />
        <div className="pod-sk-chips">
          <div className="pod-sk pod-sk-chip" />
          <div className="pod-sk pod-sk-chip" />
          <div className="pod-sk pod-sk-chip" />
        </div>
      </div>
    </div>
    {[84, 92, 78, 88, 96, 82].map((width, i) => (
      <div key={i} className="pod-sk pod-sk-line" style={{ width: `${width}%` }} />
    ))}
  </div>
);

// ─────────────────────────────────────────────────────────────────────────────
const PublicOfferDetail = () => {
  const { id }                 = useParams();
  const { t }                  = useTranslation();
  const { lang } = useLang();
  const { user }               = useAuth();
  const navigate               = useNavigate();
  const location               = useLocation();
  const { runWithPhone, phoneRequiredModal } = usePhoneRequirement();

  const [offer,   setOffer]   = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);
  const [loadedId, setLoadedId] = useState(null);
  const isLoading = loading || loadedId !== id;
  const currentError = loadedId === id ? error : null;
  const formations    = useFormationsTechMap();
  const matchFormationForSkill = buildSkillFormationMatcher(formations);

  useEffect(() => {
    let active = true;
    offersService.getOne(id)
      .then(res => {
        if (!active) return;
        const o = res.data?.offer ?? res.data?.offers?.[0] ?? res.data;
        if (!o?._id) throw new Error(t("offers.offerNotFound"));
        setError(null);
        setOffer(localizeOffer(o, lang));
      })
      .catch(err => {
        if (!active) return;
        setError(err?.response?.data?.message ?? err.message ?? t("offers.error"));
      })
      .finally(() => {
        if (active) {
          setLoadedId(id);
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [id, t, lang]);

  // SEO — uniquement une fois l'offre chargée (pas l'offre précédente pendant
  // le chargement). Titre = intitulé raccourci s'il est très long, sans le nom
  // de l'entreprise (souvent l'ancienne marque dans les données). Offre
  // introuvable ou erreur : titre dédié et page non indexée.
  const seoOffer = !isLoading && !currentError ? offer : null;
  const offerMissing = !isLoading && Boolean(currentError);
  useDocumentMeta({
    title:       seoOffer
      ? brandedTitle(seoOffer.title, BRAND_NAME, { separator: " | " })
      : offerMissing ? brandedTitle(t("offers.offerNotFound"), BRAND_NAME, { separator: " | " }) : undefined,
    description: seoOffer?.description ? truncateForSEO(seoOffer.description) : undefined,
    robots:      offerMissing ? NOINDEX_FOLLOW : undefined,
  });

  const handleApply = () => {
    if (!user) {
      navigate("/login", { state: { from: location.pathname } });
    } else {
      runWithPhone(
        () => navigate(`/dashboard/student/offers/${id}/apply`),
        { title: t("phoneRequirement.applyTitle"), message: t("phoneRequirement.applyMessage") },
      );
    }
  };

  const ls     = offer ? logoStyle(offer.companyName ?? "") : { bg: "#4F46E5", color: "#fff" };
  const skills = offer && Array.isArray(offer.skills) ? offer.skills : [];
  const desc   = offer ? (offer.description ?? offer.desc ?? "") : "";

  return (
    <div className="pod-page">
      {phoneRequiredModal}

      <SiteNavbar />

      {/* ─── CONTENT ─────────────────────────────────────────────────────── */}
      <main className="pod-main">

        {/* Back link */}
        <Link to="/offers" className="pod-back">
          <FiArrowLeft size={15} /> {t("offers.backToOffers")}
        </Link>

        {/* Loading */}
        {isLoading && <SkeletonDetail />}

        {/* Error */}
        {!isLoading && currentError && (
          <div className="pod-error">
            <FiAlertCircle size={36} />
            <p>{currentError}</p>
            <Link to="/offers" className="op-btn op-btn--outline">{t("offers.backToOffers")}</Link>
          </div>
        )}

        {/* Offer detail */}
        {!isLoading && !currentError && offer && (
          <motion.div
            className="pod-layout"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
          >
            {/* ── LEFT COLUMN ─────────────────────────────────────────── */}
            <div className="pod-left">

              {/* Header card */}
              <div className="pod-card pod-card--header">
                <div className="pod-header-top">
                  <div className="pod-logo" style={{ background: ls.bg, color: ls.color }}>
                    {(offer.companyName ?? "?")[0].toUpperCase()}
                  </div>
                  <div className="pod-header-info">
                    {offer.type && <span className="pod-type-badge">{offer.type}</span>}
                    <h1 className="pod-title">{offer.title}</h1>
                    <div className="pod-chips">
                      {offer.location && (
                        <span className="pod-chip"><FiMapPin size={12} />{offer.location}</span>
                      )}
                      {offer.duration && (
                        <span className="pod-chip"><FiClock size={12} />{offer.duration}</span>
                      )}
                      {offer.domain && (
                        <span className="pod-chip"><FiBriefcase size={12} />{offer.domain}</span>
                      )}
                      {offer.createdAt && (
                        <span className="pod-chip"><FiCalendar size={12} />{formatDate(offer.createdAt, lang)}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Description */}
              {desc && (
                <div className="pod-card">
                  <h2 className="pod-section-title">{t("offers.aboutJob")}</h2>
                  <div className="pod-desc">
                    {desc.split("\n").filter(Boolean).map((p, i) => (
                      <p key={i}>{p}</p>
                    ))}
                  </div>
                </div>
              )}

              {/* Skills */}
              {skills.length > 0 && (
                <div className="pod-card">
                  <h2 className="pod-section-title">
                    <FiCode size={16} style={{ marginInlineEnd: "0.4rem" }} />
                    {t("offers.skills")}
                  </h2>
                  <div className="pod-skills">
                    {skills.map(s => {
                      const formation = matchFormationForSkill(s);
                      return formation ? (
                        <Link
                          key={s}
                          to={`/formations/${formation.slug}`}
                          className="pod-skill pod-skill--link"
                          title={t("offers.skillLinkedToFormation", { formation: formation.title })}
                        >
                          {s}
                        </Link>
                      ) : (
                        <span key={s} className="pod-skill">{s}</span>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Info grid */}
              <div className="pod-card">
                <h2 className="pod-section-title">{t("offers.stageInfo")}</h2>
                <div className="pod-info-grid">
                  {[
                    { icon: <FiBriefcase size={15} />, label: t("offers.typeLabel"), value: offer.type },
                    { icon: <FiMapPin size={15} />,    label: t("offers.cityPlaceholder").replace("...", ""), value: offer.location },
                    { icon: <FiClock size={15} />,     label: t("offers.durationLabel"), value: offer.duration },
                    { icon: <FiBriefcase size={15} />, label: t("offers.domainLabel"), value: offer.domain },
                    { icon: <FiCalendar size={15} />,  label: t("offers.publishedAt"), value: formatDate(offer.createdAt, lang) },
                    offer.nbrInterns
                      ? { icon: <FiBriefcase size={15} />, label: t("offers.internsLabel"), value: offer.nbrInterns }
                      : null,
                  ].filter(Boolean).map((item, i) => (
                    <div key={i} className="pod-info-item">
                      <div className="pod-info-item__icon">{item.icon}</div>
                      <div>
                        <div className="pod-info-item__label">{item.label}</div>
                        <div className="pod-info-item__value">{item.value || "—"}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>

            {/* ── RIGHT SIDEBAR ────────────────────────────────────────── */}
            <aside className="pod-right">

              {/* Apply card */}
              <div className="pod-card pod-card--apply">
                <div className="pod-apply-logo" style={{ background: ls.bg, color: ls.color }}>
                  {(offer.companyName ?? "?")[0].toUpperCase()}
                </div>
                <h3 className="pod-apply-title">{offer.companyName}</h3>
                {offer.domain && <p className="pod-apply-domain">{offer.domain}</p>}
                <p className="pod-apply-prompt">{t("offers.applyPrompt")}</p>

                <button className="pod-btn-apply" onClick={handleApply}>
                  <FiSend size={15} />
                  {user ? t("offers.applyNow") : t("offers.loginToApply")}
                </button>

                <Link to="/offers" className="pod-btn-back">
                  ‹ {t("offers.backToOffers")}
                </Link>
              </div>

              {/* Meta card */}
              <div className="pod-card pod-card--meta">
                <div className="pod-meta-row">
                  <FiBriefcase size={14} className="pod-meta-icon" />
                  <span className="pod-meta-label">{t("offers.typeLabel")}</span>
                  <span className="pod-meta-value">{offer.type || "—"}</span>
                </div>
                {offer.location && (
                  <div className="pod-meta-row">
                    <FiMapPin size={14} className="pod-meta-icon" />
                    <span className="pod-meta-label">{t("offers.cityPlaceholder").replace("...", "")}</span>
                    <span className="pod-meta-value">{offer.location}</span>
                  </div>
                )}
                {offer.duration && (
                  <div className="pod-meta-row">
                    <FiClock size={14} className="pod-meta-icon" />
                    <span className="pod-meta-label">{t("offers.durationLabel")}</span>
                    <span className="pod-meta-value">{offer.duration}</span>
                  </div>
                )}
                {offer.deadline && (
                  <div className="pod-meta-row">
                    <FiCalendar size={14} className="pod-meta-icon" />
                    <span className="pod-meta-label">{t("offers.deadlineLabel")}</span>
                    <span className="pod-meta-value">
                      {new Date(offer.deadline).toLocaleDateString(
                        lang === "ar" ? "ar-TN" : lang === "en" ? "en-US" : "fr-FR",
                        { day: "numeric", month: "short", year: "numeric" }
                      )}
                    </span>
                  </div>
                )}
              </div>

            </aside>
          </motion.div>
        )}
      </main>
    </div>
  );
};

export default PublicOfferDetail;
