import { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { FiClock, FiMonitor, FiUsers, FiCpu, FiLock, FiTrendingUp, FiMessageCircle } from "react-icons/fi";
import { FaChartBar, FaRobot } from "react-icons/fa";
import { SiFlutter, SiSpringboot, SiAngular, SiReact, SiNodedotjs, SiDocker, SiKubernetes } from "react-icons/si";
import { useAuth } from "../context/AuthContext.jsx";
import SiteNavbar from "../components/common/SiteNavbar.jsx";
import Loader from "../components/common/Loader.jsx";
import EnrollmentRequestModal, { EnrollmentRequestToast } from "../components/common/EnrollmentRequestModal.jsx";
import api from "../services/api.js";
import { useDocumentMeta } from "../hooks/useDocumentMeta.js";
import { getFormationImage } from "../constants/formationImages.js";
import { buildWhatsAppLink } from "../utils/whatsapp.js";
import "./FormationsPage.css";

// ─── Icon map (keyed by slug for exact matching) ──────────────────────────────
const ICON_MAP = {
  "fullstack-spring-angular": [
    { Comp: SiSpringboot, color: "#6DB33F" },
    { Comp: SiAngular,    color: "#DD0031" },
  ],
  "mern-stack": [
    { Comp: SiReact,     color: "#61DAFB" },
    { Comp: SiNodedotjs, color: "#339933" },
  ],
  "mobile-flutter": [
    { Comp: SiFlutter,    color: "#54C5F8" },
    { Comp: SiNodedotjs,  color: "#339933" },
    { Comp: SiSpringboot, color: "#6DB33F" },
  ],
  "bi":                [{ Comp: FaChartBar,   color: "#F59E0B" }],
  "devops": [
    { Comp: SiDocker,     color: "#2496ED" },
    { Comp: SiKubernetes, color: "#326CE5" },
  ],
  "ai":                [{ Comp: FaRobot,       color: "#8B5CF6" }],
  "iot":               [{ Comp: FiCpu,         color: "#3B82F6" }],
  "cyber-security":    [{ Comp: FiLock,        color: "#10B981" }],
  "digital-marketing": [{ Comp: FiTrendingUp,  color: "#6366F1" }],
};

const getIconEntry = (slug = "") => ICON_MAP[slug] ?? [{ Comp: SiReact, color: "#61DAFB" }];

// ─── Subtle entry animation only ─────────────────────────────────────────────
const cardVariants = {
  hidden:  { opacity: 0, y: 24 },
  visible: (i) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.06, duration: 0.4, ease: "easeOut" },
  }),
};

const containerVariants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.06 } },
};

// ─────────────────────────────────────────────────────────────────────────────
const FormationsPage = () => {
  const { t }             = useTranslation();
  const { user }         = useAuth();
  const navigate         = useNavigate();
  const location         = useLocation();

  useDocumentMeta({
    title: t("formations.seoTitle"),
    description: t("formations.seoDescription"),
  });

  const [formations, setFormations] = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [enrollmentFormation, setEnrollmentFormation] = useState(null);
  const [toastVisible, setToastVisible] = useState(false);

  useEffect(() => {
    let active = true;
    api.get("/formations")
      .then(res => { if (active) setFormations(res.data); })
      .catch(err => console.error("Erreur chargement formations", err))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const handleEnroll = (formation) => {
    if (!user) {
      navigate("/login", { state: { from: location.pathname, formationId: formation._id } });
    } else if (user.role === "étudiant") {
      setEnrollmentFormation(formation);
    }
  };

  const handleRequestSuccess = () => {
    setToastVisible(true);
    setTimeout(() => setToastVisible(false), 4000);
  };

  return (
    <div className="fp-page">

      <SiteNavbar />

      {/* ─── HERO ────────────────────────────────────────────────────────────── */}
      <section className="fp-hero">
        <div className="fp-hero__inner">
          <motion.div
            className="fp-hero__content"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          >
            <span className="fp-hero__badge">
              {t("nav.formations")}
            </span>
            <h1 className="fp-hero__title">{t("formations.pageTitle")}</h1>
            <p className="fp-hero__subtitle">{t("formations.subtitle")}</p>
            <p className="fp-hero__tagline">{t("formations.tagline")}</p>
          </motion.div>
        </div>
      </section>

      {/* ─── GRID ────────────────────────────────────────────────────────────── */}
      <main className="fp-main">
        {loading ? (
          <div className="fp-loader">
            <Loader size="lg" label={t("formations.loading")} />
          </div>
        ) : formations.length === 0 ? (
          <p className="fp-empty">{t("formations.empty")}</p>
        ) : (
          <motion.div
            className="fp-grid"
            variants={containerVariants}
            initial="hidden"
            animate="visible"
          >
            {formations.map((f, index) => {
              const icons = getIconEntry(f.slug);
              const image = getFormationImage(f.slug);
              return (
                <motion.article
                  key={f._id}
                  custom={index}
                  variants={cardVariants}
                  className="fp-card"
                >
                  {/* Illustration (ou icônes tech en repli) */}
                  {image ? (
                    <Link
                      to={`/formations/${f.slug}`}
                      className="fp-card__media"
                      aria-label={`${t("formations.viewDetails")}: ${f.title}`}
                    >
                      <img src={image} alt="" loading="lazy" decoding="async" width="800" height="500" />
                    </Link>
                  ) : (
                  <Link
                    to={`/formations/${f.slug}`}
                    className="fp-card__icon-link"
                    aria-label={`${t("formations.viewDetails")}: ${f.title}`}
                  >
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      {icons.map(({ Comp: Ic, color: c }, i) => (
                        <div
                          key={i}
                          className="fp-card__icon"
                          style={{
                            background: `${c}18`,
                            color: c,
                            ...(icons.length >= 3 && { width: 38, height: 38 }),
                          }}
                        >
                          <Ic size={icons.length >= 3 ? 17 : 22} />
                        </div>
                      ))}
                    </div>
                  </Link>
                  )}

                  {/* Title */}
                  <h2 className="fp-card__title">
                    <Link to={`/formations/${f.slug}`}>{/artificial intelligence/i.test(f.title) ? f.title.replace(/\([^)]*\)/, "(AI Chatbot / Système de recommandation)") : f.title}</Link>
                  </h2>

                  {/* Description */}
                  <p className="fp-card__desc">
                    {f.description || t("formations.subtitle")}
                  </p>

                  {/* Meta chips */}
                  <div className="fp-card__meta">
                    <span className="fp-chip">
                      <FiClock size={12} />
                      {f.duration}
                    </span>
                    <span className="fp-chip">
                      <FiUsers size={12} />
                      <span>{t("formations.onsite")}</span>
                      <span className="fp-chip__prices">
                        <del className="fp-chip__old-price" aria-label={t("formations.standardPrice", { price: "600 DT/Mois" })}>600 DT/Mois</del>
                        <strong className="fp-chip__promo-price">{f.price?.onsite}</strong>
                      </span>
                    </span>
                    <span className="fp-chip">
                      <FiMonitor size={12} />
                      <span>{t("formations.online")}</span>
                      <span className="fp-chip__prices">
                        <del className="fp-chip__old-price" aria-label={t("formations.standardPrice", { price: "600 DT/Mois" })}>600 DT/Mois</del>
                        <strong className="fp-chip__promo-price">{f.price?.online}</strong>
                      </span>
                    </span>
                  </div>

                  {/* Curriculum accordion */}
                  {f.weeks?.length > 0 && (
                    <details className="fp-details">
                      <summary>{t("formations.viewProgram")}</summary>
                      <ul className="fp-weeks">
                        {f.weeks.map((w, idx) => (
                          <li key={idx}>
                            <span className="fp-week-badge">
                              {t("formations.week")} {w.week}
                            </span>
                            <span className="fp-week-text">{w.content}</span>
                          </li>
                        ))}
                      </ul>
                      {Array.isArray(f.supervision) && f.supervision.length > 0 && (
                        <p className="fp-supervision">
                          <strong>{t("formations.supervision")} :</strong>{" "}
                          {t("formations.supervisionSessions", { count: f.supervision.length })}
                        </p>
                      )}
                    </details>
                  )}

                  {/* Actions */}
                  <div className="fp-card__actions">
                    <Link to={`/formations/${f.slug}`} className="fp-card__details">
                      {t("formations.viewDetails")}
                    </Link>
                    <button
                      className="fp-card__cta"
                      onClick={() => handleEnroll(f)}
                    >
                      {user ? t("formations.enroll") : t("formations.loginToEnroll")}
                    </button>
                    <a
                      href={buildWhatsAppLink(t("formations.whatsappPrefill", { title: f.title }))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="fp-card__whatsapp"
                      aria-label={t("formationDetail.whatsapp")}
                    >
                      <FiMessageCircle size={16} />
                    </a>
                  </div>
                </motion.article>
              );
            })}
          </motion.div>
        )}
      </main>
      {enrollmentFormation && (
        <EnrollmentRequestModal
          formation={enrollmentFormation}
          onClose={() => setEnrollmentFormation(null)}
          onSuccess={handleRequestSuccess}
        />
      )}
      <EnrollmentRequestToast visible={toastVisible} />
    </div>
  );
};

export default FormationsPage;
