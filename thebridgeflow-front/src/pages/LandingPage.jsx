import { useState, useEffect, useMemo, useRef } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion, useScroll, useTransform } from "framer-motion";
import {
  FiArrowRight, FiPlay, FiPause, FiX, FiExternalLink,
  FiMapPin, FiPhone, FiMail, FiSend, FiUser, FiEdit3,
  FiFacebook, FiLinkedin, FiInstagram, FiYoutube,
  FiUsers, FiAward,
  FiClock, FiCheckCircle, FiTrendingUp,
  FiLink,
  // eslint-disable-next-line no-unused-vars
  FiShield,
  FiCpu, FiLock,
} from "react-icons/fi";
import { FaChartBar, FaRobot } from "react-icons/fa";
// Feather (react-icons/fi, utilisé pour tous les autres icônes sociaux
// ci-dessous) n'a pas de logo WhatsApp — Tabler est le set outline le plus
// proche visuellement (même grille 24x24, même épaisseur de trait ~2px),
// déjà disponible via la dépendance react-icons existante (pas un nouveau
// package).
import { TbBrandWhatsapp } from "react-icons/tb";
import { SiFlutter, SiSpringboot, SiAngular, SiReact, SiNodedotjs, SiDocker, SiKubernetes } from "react-icons/si";
import { useLang } from "../context/langContext.js";
import { useAuth } from "../context/AuthContext.jsx";
import SiteNavbar from "../components/common/SiteNavbar.jsx";
import SiteFooter from "../components/common/SiteFooter.jsx";
import { scrollToSection } from "../utils/scrollToSection.js";
import { VIDEO_URLS, extractDriveFileId } from "../constants/videoUrls.js";
import { feedbacksService } from "../services/feedbacks.service.js";
import VideoTestimonialCarousel from "../components/common/VideoTestimonialCarousel.jsx";
import TestimonialsScreenshotCarousel from "../components/common/TestimonialsScreenshotCarousel.jsx";
import TechMarquee from "../components/common/TechMarquee.jsx";
import FormationCategories from "../components/common/FormationCategories.jsx";
import CeremonySection from "../components/common/CeremonySection.jsx";
import NewsSection from "../components/common/NewsSection.jsx";
import BrandName from "../components/common/BrandName.jsx";
import { BRAND_NAME } from "../constants/brand.js";
import { resolveMediaUrl, toTestimonialItem } from "../utils/testimonialMedia.js";
import api from "../services/api.js";
import { settingsService } from "../services/settings.service.js";
import { newsletterService } from "../services/newsletter.service.js";
import { contactMessagesService } from "../services/contactMessages.service.js";
import Modal from "../components/common/Modal.jsx";
import { useDocumentMeta } from "../hooks/useDocumentMeta.js";
import { useRecaptchaCheckbox } from "../hooks/useRecaptchaCheckbox.jsx";
import { PHONE_NUMBER } from "../utils/phoneDisplay.jsx";
import { buildWhatsAppLink } from "../utils/whatsapp.js";
import { contentLangProps } from "../utils/contentLang.js";
import "./LandingPage.css";

// ─── Vidéo d'arrière-plan du hero ─────────────────────────────────────────────
// Le poster (première image de la vidéo, ~25 Ko) s'affiche tout de suite ; la
// vidéo (3,5 Mo) n'est demandée qu'une fois la page chargée et le navigateur
// inactif. Jamais téléchargée d'office si l'utilisateur demande moins
// d'animations ou économise ses données (Save-Data) : le bouton lecture/pause
// permet alors de la lancer à la demande.
const HERO_VIDEO_SRC  = "/videos/hero-background.mp4";
const HERO_POSTER_SRC = "/videos/hero-poster.webp";

function heroVideoAutoplayAllowed() {
  if (typeof window === "undefined") return false;
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const saveData = navigator.connection?.saveData === true;
  return !reduceMotion && !saveData;
}

// Rappel après l'événement load, quand le navigateur est inactif ; renvoie l'annulation.
function afterLoadWhenIdle(callback) {
  let cancelIdle = () => {};
  const start = () => {
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(callback, { timeout: 3000 });
      cancelIdle = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(callback, 1500);
      cancelIdle = () => window.clearTimeout(id);
    }
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
  return () => {
    window.removeEventListener("load", start);
    cancelIdle();
  };
}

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

function getYouTubeId(url = "") {
  return url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([^?&\s]{11})/)?.[1] || null;
}

// Lecteurs YouTube de la vidéo de présentation : chargés une seule fois puis
// pilotés (lecture/pause) par messages (enablejsapi=1), sans jamais recharger
// l'iframe — c'est le rechargement qui faisait attendre à chaque fois.
const YOUTUBE_EMBED_ORIGIN = "https://www.youtube-nocookie.com";
function sendYouTubeCommand(iframe, func) {
  iframe?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args: [] }), YOUTUBE_EMBED_ORIGIN);
}

// Section « Découvrez TheBridgeFlow en action » (vidéo de présentation) :
// masquée pour le moment, mais conservée telle quelle dans le code (JSX,
// CSS et traductions). Passer à true pour la réafficher. Tant que la valeur
// est false, PromoVideoSection n'est pas monté du tout : aucun lecteur
// YouTube/Drive préchargé, aucune vidéo demandée, aucun IntersectionObserver,
// aucun écouteur clavier ni de scroll (tilt 3D).
const SHOW_PROMO_VIDEO = false;

/* ── Présentation vidéo « Découvrez TheBridgeFlow en action » ───────────────
   Composant à part pour que tout son état (lecture, modale, préchargement des
   lecteurs, tilt 3D au scroll) n'existe que lorsqu'il est monté — voir
   SHOW_PROMO_VIDEO. `actionVideo` vient de SiteSettings (MongoDB) ; repli sur
   VIDEO_URLS tant que le fetch n'a pas répondu ou s'il échoue. */
function PromoVideoSection({ actionVideo }) {
  const { t } = useTranslation();
  const [promoOpen, setPromoOpen] = useState(false);

  /* Promo modal: ESC to close + scroll lock */
  useEffect(() => {
    if (!promoOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => { if (e.key === "Escape") setPromoOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [promoOpen]);

  // ── Scroll-tilt 3D effect for promo video section ─────────────────────
  const promoSectionRef = useRef(null);
  const isMobile = typeof window !== "undefined" && window.innerWidth < 768;
  const { scrollYProgress } = useScroll({
    target: promoSectionRef,
    offset: ["start end", "end start"],
  });
  const rotateX = useTransform(
    scrollYProgress,
    [0, 0.3, 0.7, 1],
    isMobile ? [8, 3, 0, 0] : [18, 6, 0, -2]
  );
  const scale = useTransform(
    scrollYProgress,
    [0, 0.4, 0.7, 1],
    isMobile ? [0.97, 0.99, 1, 1] : [0.92, 0.97, 1, 1]
  );

  // Lien Drive, YouTube ou vidéo envoyée depuis le PC (/uploads/…, servie par l'API).
  const promoVideoUrl = resolveMediaUrl(actionVideo?.url) || VIDEO_URLS["/stageflow-promo.mp4"];
  const promoIsDrive  = promoVideoUrl.includes("drive.google.com");
  const promoYouTubeId = getYouTubeId(promoVideoUrl);
  const promoIsYouTube = Boolean(promoYouTubeId);
  // Best-effort autoplay params for the Drive iframe preview — Google Drive's
  // embedded /preview player has no postMessage control API (unlike YouTube),
  // so play()/pause() can't be called on it from outside. `mute=1` is
  // undocumented/unverified; browsers may block audible autoplay entirely if
  // Drive ignores it. Mount/unmount (below) is the only reliable lever we have.
  const promoDriveEmbedSrc = promoVideoUrl.includes("?")
    ? `${promoVideoUrl}&autoplay=1&mute=1`
    : `${promoVideoUrl}?autoplay=1&mute=1`;
  // Fallback pour la modale : navigation privée = cookies tiers bloqués par le
  // navigateur, donc l'iframe Drive peut rester bloquée sur un écran de
  // consentement au lieu de jouer la vidéo. Un lien qui ouvre le fichier sur
  // drive.google.com dans un nouvel onglet contourne le problème (ce n'est
  // alors plus une requête cross-site en iframe, donc plus soumis au blocage).
  const promoDriveFileId = promoIsDrive ? extractDriveFileId(promoVideoUrl) : null;
  const promoDriveViewUrl = promoDriveFileId ? `https://drive.google.com/file/d/${promoDriveFileId}/view` : null;

  /* ── Preview card muted-autoplay, gated by viewport visibility (économie
     de ressources) — même pattern que VideoTestimonialCarousel.jsx. Pour la
     source Cloudinary (<video>), play()/pause() est appelé directement ;
     pour Google Drive (<iframe>), l'iframe est simplement monté/démonté
     (aucune API de contrôle externe possible sur le lecteur intégré). ── */
  const promoCardRef  = useRef(null);
  const promoVideoRef = useRef(null);
  const promoPreviewFrameRef = useRef(null);
  const promoModalFrameRef   = useRef(null);
  const [promoInView, setPromoInView] = useState(false);
  // Devient vrai (définitivement) quand la section approche de l'écran :
  // les lecteurs YouTube se chargent avant que l'utilisateur n'y arrive.
  const [promoNear, setPromoNear] = useState(false);
  const [promoPreviewLoaded, setPromoPreviewLoaded] = useState(false);

  useEffect(() => {
    const el = promoCardRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setPromoInView(entry.isIntersecting),
      { threshold: 0.25 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = promoCardRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setPromoNear(true);
        observer.disconnect();
      }
    }, { rootMargin: "800px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (promoIsDrive) return; // iframe: géré par mount/unmount, pas par play()/pause()
    if (promoIsYouTube) {
      // Aperçu muet : lecture quand la section est visible et la modale fermée.
      sendYouTubeCommand(promoPreviewFrameRef.current, promoInView && !promoOpen ? "playVideo" : "pauseVideo");
      return;
    }
    const v = promoVideoRef.current;
    if (!v) return;
    if (promoInView) v.play().catch(() => {});
    else v.pause();
  }, [promoInView, promoIsDrive, promoIsYouTube, promoOpen]);

  // Modale YouTube : le lecteur est déjà chargé (caché), il démarre tout de suite.
  // Quelques rappels couvrent le cas où il finit juste de s'initialiser.
  useEffect(() => {
    if (!promoIsYouTube) return undefined;
    const frame = promoModalFrameRef.current;
    if (!promoOpen) {
      sendYouTubeCommand(frame, "pauseVideo");
      return undefined;
    }
    const timers = [0, 400, 1200].map((delay) => setTimeout(() => sendYouTubeCommand(frame, "playVideo"), delay));
    return () => timers.forEach(clearTimeout);
  }, [promoOpen, promoIsYouTube]);

  return (
    <section className="lp-promo-video" ref={promoSectionRef}>
      <div className="lp-promo-video__inner">

        {/* Header */}
        <motion.div
          className="lp-section-header"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
        >
          <h2 className="lp-section-title">{t("landing.promoTitle")}</h2>
          <p className="lp-section-sub">
            {t("landing.promoSub")}
          </p>
        </motion.div>

        {/* Cadre "tablette" avec effet de tilt 3D au scroll — le tilt
            s'applique à l'ensemble du cadre (bordure + vidéo), pas
            seulement au contenu vidéo, pour un vrai effet d'appareil qui
            se redresse. */}
        <motion.div
          style={{
            perspective: "1000px",
            rotateX,
            scale,
          }}
        >
          <div className="lp-promo-video__frame">
            <button
              className="lp-promo-video__card"
              ref={promoCardRef}
              onClick={() => setPromoOpen(true)}
              aria-label={t("landing.promoPlayAriaLabel")}
            >
              {/* Autoplay preview — muted, loop, no controls. Play/pause
                  piloté par IntersectionObserver (voir promoInView) :
                  ne consomme des ressources que quand la section est
                  visible à l'écran. */}
              {promoIsDrive ? (
                promoInView && (
                  <iframe
                    className="lp-promo-video__preview"
                    src={promoDriveEmbedSrc}
                    allow="autoplay; encrypted-media"
                    title={t("landing.promoVideoLabel")}
                    tabIndex={-1}
                  />
                )
              ) : promoIsYouTube ? (
                <>
                  {/* Image de la vidéo affichée tout de suite, en attendant le lecteur. */}
                  <img
                    className="lp-promo-video__preview"
                    src={`https://i.ytimg.com/vi/${promoYouTubeId}/hqdefault.jpg`}
                    alt=""
                    aria-hidden="true"
                  />
                  {/* Chargé dès que la section approche, puis jamais démonté :
                      mis en pause/relancé selon la visibilité (voir effets). */}
                  {promoNear && (
                    <iframe
                      ref={promoPreviewFrameRef}
                      className={`lp-promo-video__preview lp-promo-video__preview--youtube${promoPreviewLoaded ? " is-loaded" : ""}`}
                      src={`${YOUTUBE_EMBED_ORIGIN}/embed/${promoYouTubeId}?autoplay=1&mute=1&controls=0&loop=1&playlist=${promoYouTubeId}&playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`}
                      allow="autoplay; encrypted-media; picture-in-picture"
                      title={t("landing.promoVideoLabel")}
                      tabIndex={-1}
                      onLoad={() => setTimeout(() => setPromoPreviewLoaded(true), 600)}
                    />
                  )}
                </>
              ) : (
                <video
                  ref={promoVideoRef}
                  className="lp-promo-video__preview"
                  src={promoVideoUrl}
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  tabIndex={-1}
                />
              )}
              {/* Subtle gradient overlay (glassmorphism feel) */}
              <div className="lp-promo-video__card-overlay" />
              <div className="lp-promo-video__play-ring">
                <FiPlay size={28} />
              </div>
              <div className="lp-promo-video__caption">
                <span className="lp-promo-video__caption-label">{t("landing.promoVideoLabel")}</span>
                <span className="lp-promo-video__caption-sub">{t("landing.promoVideoSub")}</span>
              </div>
            </button>
          </div>
        </motion.div>
      </div>

      {/* Promo modal — pour YouTube, rendue (cachée) dès que la section
          approche : son lecteur est déjà chargé quand on clique. */}
      {(promoOpen || (promoIsYouTube && promoNear)) && (
        <div
          className={`lp-promo-video__overlay${promoOpen ? "" : " lp-promo-video__overlay--preload"}`}
          onClick={() => setPromoOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-hidden={promoOpen ? undefined : true}
          aria-label={t("landing.promoModalAriaLabel")}
        >
          <motion.div
            className="lp-promo-video__modal"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={promoOpen ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.22 }}
          >
            <button
              className="lp-promo-video__modal-close"
              onClick={() => setPromoOpen(false)}
              aria-label={t("applications.closeModal")}
            >
              <FiX size={18} />
            </button>
            {promoIsDrive && promoDriveViewUrl && (
              <a
                className="lp-promo-video__modal-external"
                href={promoDriveViewUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t("coursePreview.openExternalHint")}
              >
                <FiExternalLink size={13} />
                <span>{t("coursePreview.openExternal")}</span>
              </a>
            )}
            {promoIsDrive ? (
              <iframe
                className="lp-promo-video__modal-video"
                src={promoVideoUrl}
                allow="autoplay; encrypted-media"
                allowFullScreen
                title={`${t("landing.promoVideoLabel")} — ${BRAND_NAME}`}
              />
            ) : promoIsYouTube ? (
              <iframe
                ref={promoModalFrameRef}
                className="lp-promo-video__modal-video"
                // Pas d'autoplay : préchargée cachée, lancée par message à l'ouverture.
                src={`${YOUTUBE_EMBED_ORIGIN}/embed/${promoYouTubeId}?rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
                title={t("landing.promoVideoLabel")}
                tabIndex={promoOpen ? undefined : -1}
                onLoad={() => {
                  // Ouverte avant la fin du chargement : on lance dès que possible.
                  if (promoOpen) [300, 1000].forEach((delay) => setTimeout(() => sendYouTubeCommand(promoModalFrameRef.current, "playVideo"), delay));
                }}
              />
            ) : (
              <video
                className="lp-promo-video__modal-video"
                src={promoVideoUrl}
                controls
                autoPlay
                preload="metadata"
                controlsList="nodownload"
                disablePictureInPicture
                onContextMenu={(e) => e.preventDefault()}
              >
                <track kind="captions" />
              </video>
            )}
          </motion.div>
        </div>
      )}
    </section>
  );
}

/* Placeholder discret pendant le chargement des témoignages/captures depuis
   l'API — évite un flash de section vide entre le montage et la résolution
   du fetch (voir testimonialVideos/screenshotItems, initialisés à `null`). */
function TestimonialsLoadingSkeleton() {
  return (
    <div className="lp-testi-skeleton" aria-hidden="true">
      <div className="lp-testi-skeleton__row">
        {[0, 1, 2, 3].map((i) => <div key={i} className="lp-testi-skeleton__card" />)}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
export default function LandingPage() {
  const { t }                       = useTranslation();
  const { lang } = useLang();
  // eslint-disable-next-line no-unused-vars
  const { user }                    = useAuth();
  // eslint-disable-next-line no-unused-vars
  const navigate                    = useNavigate();
  const location                    = useLocation();

  const [form,        setForm]        = useState({ name: "", email: "", subject: "", message: "" });
  const [sent,        setSent]        = useState(false);
  const [contactSending, setContactSending] = useState(false);
  const [contactError, setContactError] = useState("");
  const [newsletter,  setNewsletter]  = useState("");
  const [newsletterStatus, setNewsletterStatus] = useState(null);
  const [newsletterSubmitting, setNewsletterSubmitting] = useState(false);
  // Une case « Je ne suis pas un robot » par formulaire (contact et newsletter).
  const contactCaptcha = useRecaptchaCheckbox();
  const newsletterCaptcha = useRecaptchaCheckbox();
  const [allFormations, setAllFormations] = useState([]);
  const [ceremonyEnabled, setCeremonyEnabled] = useState(false);
  // Textes des formations saisis en français : langue indiquée hors interface FR.
  const formationLang = contentLangProps(lang);

  // La langue de <html> suit l'interface (LangContext) : pas de `lang` ici.
  useDocumentMeta({
    title: t("landing.seoTitle"),
    description: t("landing.seoDescription"),
  });

  // ── Vidéo d'arrière-plan du hero : `null` = pas encore demandée (poster seul).
  const heroVideoRef = useRef(null);
  const [heroVideoSrc, setHeroVideoSrc] = useState(null);
  const [heroVideoPaused, setHeroVideoPaused] = useState(() => !heroVideoAutoplayAllowed());

  useEffect(() => {
    if (!heroVideoAutoplayAllowed()) return undefined;
    return afterLoadWhenIdle(() => setHeroVideoSrc(HERO_VIDEO_SRC));
  }, []);

  useEffect(() => {
    const video = heroVideoRef.current;
    if (!video || !heroVideoSrc) return;
    if (heroVideoPaused) {
      video.pause();
      return;
    }
    // Lecture automatique refusée par le navigateur : le bouton repasse sur « Lire ».
    video.play()?.catch?.(() => setHeroVideoPaused(true));
  }, [heroVideoSrc, heroVideoPaused]);

  const toggleHeroVideo = () => {
    if (heroVideoPaused && !heroVideoSrc) setHeroVideoSrc(HERO_VIDEO_SRC);
    setHeroVideoPaused((paused) => !paused);
  };

  // Smart scroll: when landing via navigate('/', { state: { scrollTo: 'features' } })
  useEffect(() => {
    const target = location.state?.scrollTo;
    if (!target) return;
    // Small delay to let page render
    const t = setTimeout(() => scrollToSection(target), 120);
    return () => clearTimeout(t);
  }, [location.state]);

  // Fetch all formations once — filtering/slicing happens client-side below
  useEffect(() => {
    api.get("/formations")
      .then(res => setAllFormations(res.data || []))
      .catch(() => {});
  }, []);

  // Formations Populaires : 4 premières formations
  const displayedFormations = useMemo(() => allFormations.slice(0, 4), [allFormations]);

  const handleContact = async (e) => {
    e.preventDefault();
    if (contactSending) return;
    if (contactCaptcha.missing) {
      setContactError(t("captcha.required"));
      return;
    }
    setContactSending(true);
    setContactError("");
    try {
      await contactMessagesService.submit(form, contactCaptcha.requestConfig);
      setSent(true);
      setForm({ name: "", email: "", subject: "", message: "" });
      setTimeout(() => setSent(false), 4000);
    } catch (error) {
      // Message du serveur seulement pour une erreur 4xx (validation, captcha,
      // trop d'envois) ; réseau ou 5xx : message générique traduit.
      const status = error.response?.status;
      const serverMessage = status >= 400 && status < 500 ? error.response?.data?.message : "";
      setContactError(serverMessage || t("landing.contactError"));
    } finally {
      setContactSending(false);
      contactCaptcha.reset();
    }
  };

  const handleNewsletterSubmit = async (e) => {
    e.preventDefault();
    if (newsletterSubmitting) return;
    if (newsletterCaptcha.missing) {
      setNewsletterStatus({ type: "error", message: t("captcha.required") });
      return;
    }
    setNewsletterSubmitting(true);
    setNewsletterStatus(null);
    try {
      const { data } = await newsletterService.subscribe(newsletter, lang, newsletterCaptcha.requestConfig);
      setNewsletterStatus({ type: "success", message: data.message || t("landing.newsletterSuccess") });
      setNewsletter("");
    } catch (err) {
      setNewsletterStatus({
        type: "error",
        message: err.response?.data?.message || t("landing.newsletterError"),
      });
    } finally {
      setNewsletterSubmitting(false);
      newsletterCaptcha.reset();
    }
  };

  // ── Vidéo "Découvrez TheBridgeFlow en action" — pilotée par SiteSettings
  // (MongoDB), plus l'ancien VIDEO_URLS["/stageflow-promo.mp4"] codé en dur.
  // Fallback conservé si le fetch échoue ou tant qu'il n'a pas résolu.
  // Transmise à PromoVideoSection, monté seulement si SHOW_PROMO_VIDEO.
  const [actionVideo, setActionVideo] = useState(null);
  // Témoignages vidéo Summer Camp/PFE/Formation — pilotés par
  // SiteSettings.testimonialVideos (MongoDB, gérés depuis
  // /dashboard/admin/feedbacks), plus l'ancien testimonials.js codé en dur en
  // fallback. `null` = pas encore chargé (affiche TestimonialsLoadingSkeleton),
  // `[]` = chargé mais vide pour cette catégorie. Un seul fetch sert les 3
  // catégories (déjà toutes dans data.testimonialVideos), pas besoin d'un
  // appel séparé par section.
  const [testimonialVideos, setTestimonialVideos] = useState(null);
  useEffect(() => {
    settingsService.get()
      .then(({ data }) => {
        setActionVideo(data.actionVideo);
        setTestimonialVideos(data.testimonialVideos || []);
        setCeremonyEnabled(data.ceremonyEnabled === true);
      })
      .catch(() => setTestimonialVideos([])); // actionVideo garde son fallback VIDEO_URLS
  }, []);

  const summerCampTestimonials = testimonialVideos?.filter((v) => v.category === "summer-camp").map(toTestimonialItem) ?? null;
  const pfeTestimonials        = testimonialVideos?.filter((v) => v.category === "pfe").map(toTestimonialItem) ?? null;
  const formationTestimonials  = testimonialVideos?.filter((v) => v.category === "formation").map(toTestimonialItem) ?? null;

  // Captures d'écran de témoignages — pilotées par TestimonialScreenshot
  // (MongoDB), plus l'ancien screenshotTestimonials.js codé en dur en fallback.
  const [screenshotItems, setScreenshotItems] = useState(null);
  useEffect(() => {
    feedbacksService.getScreenshots()
      .then(({ data }) => setScreenshotItems(data.map((s) => ({ id: s._id, src: resolveMediaUrl(s.imageUrl) }))))
      .catch(() => setScreenshotItems([]));
  }, []);

  // Sens de lecture : porté par <html dir> (LangContext), plus par ce conteneur.
  return (
    <div className="landing">

      <SiteNavbar />

      <main id="main-content" tabIndex={-1}>

      {/* ── HERO ─────────────────────────────────────────────────────────── */}
      <section id="hero" className="lp-hero">
        <video
          ref={heroVideoRef}
          className="lp-hero__video"
          src={heroVideoSrc || undefined}
          poster={HERO_POSTER_SRC}
          preload="none"
          muted
          loop
          playsInline
          aria-hidden="true"
        />
        <div className="lp-hero__overlay" aria-hidden="true" />
        <div className="lp-hero__inner">
          {/* Texte visible dès le premier affichage (LCP) : seul le
              déplacement est animé, jamais l'opacité. */}
          <motion.div
            className="lp-hero__content"
            initial={{ y: 28 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.55, ease: "easeOut" }}
          >
            <span className="lp-badge">{t("landing.heroBadge")}</span>
            <h1 className="lp-hero__title">
              <span>{t("landing.heroTitle1")}</span><br />
              <span className="lp-accent">{t("landing.heroTitle2")}</span>
            </h1>
            <p className="lp-hero__desc">{t("landing.heroDesc")}</p>
            <div className="lp-hero__ctas">
              <Link to="/formations" className="btn btn-primary btn-lg">
                {t("landing.ctaFormations")} <FiArrowRight />
              </Link>
              <Link to="/offers" className="btn btn-outline btn-lg">
                {t("landing.ctaStart")}
              </Link>
            </div>
            {/* Remplace la ligne de badges texte — style dédié, distinct de
                .lp-contact__social-btn (celle-ci reste inchangée dans Contact/Footer) */}
            <div className="lp-hero__socials">
              <a href="https://www.facebook.com/9antra.tn" target="_blank" rel="noopener noreferrer" aria-label="Facebook"  className="lp-hero__social-btn"><FiFacebook  size={20} /></a>
              <a href="https://www.linkedin.com/company/9antra-tn-the-bridge/" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn"  className="lp-hero__social-btn"><FiLinkedin  size={20} /></a>
              <a href="https://www.instagram.com/9antra.tn_the_bridge/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="lp-hero__social-btn"><FiInstagram size={20} /></a>
              <a href="https://www.youtube.com/@9antra.tn_the_bridge" target="_blank" rel="noopener noreferrer" aria-label="YouTube" className="lp-hero__social-btn"><FiYoutube size={20} /></a>
              <a href={buildWhatsAppLink(t("common.whatsappPrefill"))} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="lp-hero__social-btn"><TbBrandWhatsapp size={21} /></a>
            </div>
          </motion.div>
        </div>
        {/* Vidéo en boucle : moyen de l'arrêter (WCAG 2.2.2). */}
        <button
          type="button"
          className="lp-hero__video-toggle"
          onClick={toggleHeroVideo}
          aria-label={heroVideoPaused ? t("landing.heroVideoPlay") : t("landing.heroVideoPause")}
          title={heroVideoPaused ? t("landing.heroVideoPlay") : t("landing.heroVideoPause")}
        >
          {heroVideoPaused ? <FiPlay aria-hidden="true" /> : <FiPause aria-hidden="true" />}
        </button>
      </section>

      {/* ── BANDE DE LOGOS TECHS — vitrine statique complète, indépendante de
          formation.technologies (utilisé uniquement sur FormationDetail) ── */}
      <TechMarquee
        title={t("landing.techMarqueeTitle")}
        subtitle={t("landing.techMarqueeSub")}
      />

      {/* ── CATÉGORIES DE FORMATIONS ──────────────────────────────────────── */}
      {allFormations.length > 0 && (
        <FormationCategories formations={allFormations} />
      )}

      {/* ── FORMATIONS POPULAIRES ─────────────────────────────────────────── */}
      {allFormations.length > 0 && (
        <section id="formations-populaires" className="lp-popular">
          <div className="lp-popular__inner">
            <div className="lp-section-header">
              <h2 className="lp-section-title">{t("landing.popularTitle")}</h2>
              <p className="lp-section-sub">{t("landing.popularSub")}</p>
            </div>
            {displayedFormations.length === 0 && (
              <p className="lp-popular__empty">{t("landing.popularEmptyCategory")}</p>
            )}
            <div className="lp-popular__grid">
              {displayedFormations.map((f, i) => {
                const icons = getIconEntry(f.slug);
                return (
                  <motion.div
                    key={f._id}
                    className="lp-pop-card"
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.07, duration: 0.4 }}
                  >
                    {/* Même destination que le titre et le bouton : hors du
                        parcours clavier et des lecteurs d'écran. */}
                    <Link
                      to={`/formations/${f.slug}`}
                      className="lp-pop-card__icons"
                      tabIndex={-1}
                      aria-hidden="true"
                    >
                      {icons.map(({ Comp: Ic, color: c }, j) => (
                        <div
                          key={j}
                          className="lp-pop-card__icon"
                          style={{
                            background: `${c}18`,
                            color: c,
                            ...(icons.length >= 3 && { width: 38, height: 38 }),
                          }}
                        >
                          <Ic size={icons.length >= 3 ? 17 : 24} />
                        </div>
                      ))}
                    </Link>
                    <h3 className="lp-pop-card__title" {...formationLang}>
                      <Link to={`/formations/${f.slug}`}>{f.title}</Link>
                    </h3>
                    <p className="lp-pop-card__desc" {...formationLang}>
                      {f.description
                        ? f.description.slice(0, 100) + (f.description.length > 100 ? "…" : "")
                        : ""}
                    </p>
                    <div className="lp-pop-card__meta">
                      <span className="lp-pop-chip" {...formationLang}>
                        <FiClock size={12} aria-hidden="true" /> {f.duration}
                      </span>
                      {f.price?.onsite && (
                        <span className="lp-pop-chip lp-pop-chip--price" {...formationLang}>
                          {f.price.onsite}
                        </span>
                      )}
                    </div>
                    <Link to={`/formations/${f.slug}`} className="lp-pop-card__cta">
                      {t("landing.viewDetails")} <FiArrowRight size={14} />
                    </Link>
                  </motion.div>
                );
              })}
            </div>
            <div className="lp-popular__footer">
              <Link to="/formations" className="btn btn-outline">
                {t("landing.viewAllFormations")}
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ── CÉRÉMONIE — après les formations (ce qu'on apprend), avant les
          témoignages (ce qu'on en dit) : montre ce que les étudiants
          construisent concrètement (projets de stage/PFE votés par la
          communauté), en pont narratif entre les deux. ──────────────────── */}
      {ceremonyEnabled && <CeremonySection />}

      {/* ── TESTIMONIALS (vidéo) — 3 carrousels distincts : PFE, feedbacks Summer Camp, puis ambiance.
          Les trois catégories viennent de SiteSettings.testimonialVideos. ── */}
      {pfeTestimonials === null ? (
        <TestimonialsLoadingSkeleton />
      ) : (
        <VideoTestimonialCarousel
          sectionId="testimonials-pfe"
          items={pfeTestimonials}
          title={t("landing.testiPfeTitle")}
          subtitle={t("landing.testiPfeSub")}
          ctaLabel={t("testimonials.ctaDefault")}
          ctaHref="/formations"
        />
      )}
      {formationTestimonials === null ? (
        <TestimonialsLoadingSkeleton />
      ) : (
        <VideoTestimonialCarousel
          sectionId="testimonials-formation"
          items={formationTestimonials}
          title={t("landing.testiFormationTitle")}
          subtitle={t("landing.testiFormationSub")}
          ctaLabel={t("testimonials.ctaDefault")}
          ctaHref="/formations"
        />
      )}
      {summerCampTestimonials === null ? (
        <TestimonialsLoadingSkeleton />
      ) : (
        <VideoTestimonialCarousel
          sectionId="testimonials-summer-camp"
          items={summerCampTestimonials}
          title={t("landing.testiSummerCampTitle")}
          subtitle={t("landing.testiSummerCampSub")}
          ctaLabel={t("testimonials.ctaDefault")}
          ctaHref="/formations"
        />
      )}

      {/* ── TÉMOIGNAGES (screenshots) — section distincte, indépendante du
          carousel vidéo ci-dessus. Données réelles depuis TestimonialScreenshot
          (API /api/testimonial-screenshots), gérées depuis /dashboard/admin/feedbacks. ── */}
      {screenshotItems === null ? (
        <TestimonialsLoadingSkeleton />
      ) : (
        <TestimonialsScreenshotCarousel
          title={t("landing.screenshotTestiTitle")}
          subtitle={t("landing.screenshotTestiSub")}
          items={screenshotItems}
        />
      )}

      {/* ── PRÉSENTATION VIDÉO — masquée tant que SHOW_PROMO_VIDEO vaut false ── */}
      {SHOW_PROMO_VIDEO && <PromoVideoSection actionVideo={actionVideo} />}

      {/* ── WHY CHOOSE US — 3 cartes (une rangée de 3 sur desktop, empilées
          sur mobile) ────────────────────────────────────────────────────── */}
      <section id="features" className="lp-why">
        <div className="lp-why__inner">
          <div className="lp-section-header">
            <h2 className="lp-section-title">{t("landing.whyTitle")}</h2>
            <p className="lp-section-sub">{t("landing.whySub")}</p>
          </div>
          <div className="lp-why__grid">
            {[
              { key: "why3", titleKey: "landing.why3Title", descKey: "landing.why3Desc", icon: <FiUsers size={24} />, color: "#F59E0B" },
              { key: "why6", titleKey: "landing.why6Title", descKey: "landing.why6Desc", icon: <FiAward size={24} />, color: "#06B6D4" },
              { key: "why9", titleKey: "landing.why9Title", descKey: "landing.why9Desc", icon: <FiLink  size={24} />, color: "#22C55E" },
            ].map((f, i) => (
              <motion.div
                key={f.key}
                className="lp-why-card"
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.06, duration: 0.4 }}
              >
                <div className="lp-why-card__icon" style={{ background: `${f.color}18`, color: f.color }}>
                  {f.icon}
                </div>
                <h3 className="lp-why-card__title">{t(f.titleKey)}</h3>
                <p className="lp-why-card__desc">{t(f.descKey)}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── ACTUALITÉS & BLOGS ──────────────────────────────────────────────── */}
      <NewsSection lang={lang} limit={3} />

      {/* ── CONTACT ──────────────────────────────────────────────────────── */}
      <section id="contact" className="lp-contact">
        <div className="lp-contact__inner">

          {/* Left: form */}
          <div className="lp-contact__form-wrap">
            <h2 className="lp-contact__title">{t("landing.contactTitle")}</h2>
            <p className="lp-contact__sub">{t("landing.contactSub")}</p>

            {/* Zone d'annonce toujours présente (vide au repos) : le message
                de succès est lu de façon fiable par les lecteurs d'écran. */}
            <div role="status">
              {sent && (
                <div className="lp-contact__success">
                  <FiCheckCircle aria-hidden="true" /> {t("landing.contactSuccess")}
                </div>
              )}
            </div>
            {contactError && <div className="lp-contact__success lp-contact__error" role="alert">{contactError}</div>}

            {/* Libellés lus par les lecteurs d'écran (le visuel garde les placeholders). */}
            <form className="lp-contact__form" onSubmit={handleContact}>
              <div className="lp-form-row">
                <div className="lp-input-wrap">
                  <span className="lp-input-icon"><FiUser aria-hidden="true" /></span>
                  <label htmlFor="lp-contact-name" className="sr-only">{t("landing.contactName")}</label>
                  <input
                    id="lp-contact-name"
                    name="name"
                    autoComplete="name"
                    required
                    value={form.name}
                    onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                    className="lp-input"
                    placeholder={t("landing.contactName")}
                  />
                </div>
                <div className="lp-input-wrap">
                  <span className="lp-input-icon"><FiMail aria-hidden="true" /></span>
                  <label htmlFor="lp-contact-email" className="sr-only">{t("landing.contactEmail")}</label>
                  <input
                    id="lp-contact-email"
                    name="email"
                    autoComplete="email"
                    required
                    type="email"
                    value={form.email}
                    onChange={e => setForm(p => ({ ...p, email: e.target.value }))}
                    className="lp-input"
                    placeholder={t("landing.contactEmail")}
                  />
                </div>
              </div>
              <div className="lp-input-wrap">
                <span className="lp-input-icon"><FiMapPin aria-hidden="true" /></span>
                <label htmlFor="lp-contact-subject" className="sr-only">{t("landing.contactSubject")}</label>
                <input
                  id="lp-contact-subject"
                  name="subject"
                  required
                  value={form.subject}
                  onChange={e => setForm(p => ({ ...p, subject: e.target.value }))}
                  className="lp-input"
                  placeholder={t("landing.contactSubject")}
                />
              </div>
              <div className="lp-input-wrap lp-input-wrap--textarea">
                <span className="lp-input-icon lp-input-icon--top"><FiEdit3 aria-hidden="true" /></span>
                <label htmlFor="lp-contact-message" className="sr-only">{t("landing.contactMessage")}</label>
                <textarea
                  id="lp-contact-message"
                  name="message"
                  required
                  rows={5}
                  value={form.message}
                  onChange={e => setForm(p => ({ ...p, message: e.target.value }))}
                  className="lp-input lp-textarea"
                  placeholder={t("landing.contactMessage")}
                />
              </div>
              {contactCaptcha.widget}
              <button type="submit" className="btn btn-primary lp-contact__submit" disabled={contactSending}>
                {contactSending ? t("landing.contactSending") : t("landing.contactSend")} <FiSend size={16} />
              </button>
            </form>
          </div>

          {/* Right: info + map */}
          <div className="lp-contact__info-wrap">
            <div className="lp-contact__info-card--full">
              {/* Brand */}
              <div className="lp-contact__brand">
                <img src="/favicon.png" alt="" className="lp-nav__logo-icon" />
                <BrandName className="lp-contact__brand-name" accentClassName="lp-accent" />
              </div>
              <p className="lp-contact__info-desc">{t("landing.contactSub")}</p>

              {/* Info list */}
              <div className="lp-contact__info-list">
                {[
                  { icon: <FiPhone size={16} />, label: t("landing.contactPhone"), val: PHONE_NUMBER, ltr: true },
                  { icon: <FiMail  size={16} />, label: t("profile.email"),        val: "contact@9antra.tn" },
                ].map(info => (
                  <div key={info.label} className="lp-contact__info-item">
                    <div className="lp-contact__info-icon">{info.icon}</div>
                    <div>
                      <div className="lp-contact__info-label">{info.label}</div>
                      <div className="lp-contact__info-val" dir={info.ltr ? "ltr" : undefined}>{info.val}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Social links */}
              <div className="lp-contact__socials">
                <a href="https://www.facebook.com/9antra.tn" target="_blank" rel="noopener noreferrer" aria-label="Facebook"  className="lp-contact__social-btn"><FiFacebook  size={17} /></a>
                <a href="https://www.linkedin.com/company/9antra-tn-the-bridge/" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn"  className="lp-contact__social-btn"><FiLinkedin  size={17} /></a>
                <a href="https://www.instagram.com/9antra.tn_the_bridge/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="lp-contact__social-btn"><FiInstagram size={17} /></a>
              </div>

              {/* Adresses — 3 localisations, chacune avec un lien Google Maps */}
              <div className="lp-contact__addresses">
                <div className="lp-contact__map-label">
                  <FiMapPin size={14} /> {t("landing.mapTitle")}
                </div>
                {[
                  { city: "FIQR Coworking Space", place: "24 Rue Mendes France, Ariana 2036", href: "https://maps.app.goo.gl/R4JBunHzfqFemjNX9" },
                  { city: "Lac 1, Tunis", place: "Level 1", href: "https://maps.app.goo.gl/fapcW6wn8dZgZaFX9" },
                  { city: "Sahloul, Sousse", place: "Rockets", href: "https://maps.app.goo.gl/YJY6vKBw1RJJ9XEo7" },
                ].map(addr => (
                  <div key={addr.city} className="lp-contact__address-card">
                    <div className="lp-contact__address-icon"><FiMapPin size={16} /></div>
                    <div className="lp-contact__address-text">
                      <div className="lp-contact__address-city">{addr.city}</div>
                      <div className="lp-contact__address-place">{addr.place}</div>
                    </div>
                    <a href={addr.href} target="_blank" rel="noopener noreferrer" className="lp-contact__address-link">
                      {t("landing.viewOnMaps")}
                    </a>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── NEWSLETTER ───────────────────────────────────────────────────── */}
      <section className="lp-newsletter">
        <div className="lp-newsletter__inner">
          <div>
            <div className="lp-newsletter__icon"><FiSend aria-hidden="true" /></div>
            <h2 className="lp-newsletter__title">{t("landing.newsletterTitle")}</h2>
            <p className="lp-newsletter__sub">{t("landing.newsletterSub")}</p>
          </div>
          <form className="lp-newsletter__form" onSubmit={handleNewsletterSubmit}>
            <input
              type="email"
              name="email"
              required
              maxLength={254}
              value={newsletter}
              onChange={e => { setNewsletter(e.target.value); setNewsletterStatus(null); }}
              className="lp-newsletter__input"
              placeholder={t("landing.newsletterInput")}
              aria-label={t("landing.newsletterInput")}
              autoComplete="email"
            />
            <button className="btn btn-primary" type="submit" disabled={newsletterSubmitting}>
              {newsletterSubmitting ? t("landing.newsletterSubmitting") : t("landing.newsletterBtn")}
            </button>
            {newsletterCaptcha.widget}
          </form>
        </div>
      </section>

      </main>

      {newsletterStatus && (
        <Modal
          title={newsletterStatus.type === "success" ? t("landing.newsletterSuccessTitle") : t("landing.newsletterErrorTitle")}
          onClose={() => setNewsletterStatus(null)}
          footer={<button type="button" className="btn btn-primary" onClick={() => setNewsletterStatus(null)}>{t("common.close")}</button>}
        >
          <p role={newsletterStatus.type === "error" ? "alert" : "status"}>{newsletterStatus.message}</p>
        </Modal>
      )}

      <SiteFooter />

    </div>
  );
}
