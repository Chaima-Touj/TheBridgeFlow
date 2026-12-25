import { useState, useEffect, useRef, useMemo } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiLogIn, FiMoon, FiSun } from "react-icons/fi";
import { useTheme } from "../../context/ThemeContext.jsx";
import { useLang } from "../../context/langContext.js";
import { useAuth } from "../../context/AuthContext.jsx";
import LangFlags from "./LangFlags.jsx";
import BrandName from "./BrandName.jsx";
import AnimatedNavBar, { AnimatedNavBarProbe } from "./AnimatedNavBar.jsx";
import { useAdaptiveNav } from "../../hooks/useAdaptiveNav.js";
import { NAV_MEASURED_LEVELS, NAV_MODES } from "../../utils/adaptiveNavMode.js";
import { scrollToSection } from "../../utils/scrollToSection.js";
import { getToken } from "../../utils/tokenStorage.js";
import "./SiteNavbar.css";

/* Config canonique unique de navigation. Les entrées publiques principales
   ont chacune une route réelle afin que les liens soient aussi accessibles
   après actualisation ou ouverture directe de leur URL. « À propos » et
   « Contact » ne sont plus dans la barre : leurs pages (/about, /contact)
   restent accessibles depuis le pied de page (SiteFooter). */
const NAV_ITEMS = [
  { key: "home",         to: "/",             anchorId: "hero" },
  { key: "pfePack",      to: "/pack-pfe" },
  { key: "summerCamp",   to: "/summer-camp" },
  { key: "offers",       to: "/offers" },
  { key: "formations",   to: "/formations" },
  { key: "events",       to: "/events" },
  { key: "pricing",      to: "/tarifs" },
  { key: "testimonials", to: "/testimonials" },
  { key: "news",         to: "/blog" },
];
const ANCHOR_ITEMS = NAV_ITEMS.filter((i) => i.anchorId);

/* Classes CSS de chaque niveau de la barre (voir useAdaptiveNav et
   SiteNavbar.css) : « tight » reprend tout « small », « minimal » reprend
   tout « tight ». Le même jeu sert à la vraie rangée (préfixe lp-nav) et à
   sa sonde de mesure (préfixe lp-nav__probe). */
const LEVEL_CLASSES = {
  large:     ["large"],
  medium:    ["medium"],
  small:     ["small"],
  tight:     ["small", "tight"],
  minimal:   ["small", "tight", "minimal"],
  collapsed: ["collapsed"],
};
const levelClassNames = (prefix, level) =>
  LEVEL_CLASSES[level].map((name) => `${prefix}--${name}`).join(" ");
const AVATAR_COLORS = [
  "#4F46E5", "#10B981", "#F59E0B", "#EF4444",
  "#8B5CF6", "#0EA5E9", "#EC4899",
];

function getAvatarColor(name = "") {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export default function SiteNavbar() {
  const { t }                  = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const { lang }                = useLang();
  const { user, loading, logout } = useAuth();
  const location                = useLocation();
  const navigate                = useNavigate();

  const [menuOpen,      setMenuOpen]      = useState(false);
  const [userMenuOpen,  setUserMenuOpen]  = useState(false);
  const [scrollSpyKey,  setScrollSpyKey]  = useState("home");
  const navRef      = useRef(null);
  const userMenuRef = useRef(null);
  const navProbesRef = useRef([]);
  const { mode: navMode, measured: navMeasured } = useAdaptiveNav(navRef, navProbesRef, [lang]);
  // Fenêtre élargie menu ouvert : le menu mobile se ferme avec son bouton.
  if (menuOpen && navMode !== NAV_MODES.COLLAPSED) setMenuOpen(false);
  // Session en cours de vérification : la place de l'avatar est gardée, sans
  // montrer « Se connecter » puis changer la barre à la réponse du serveur.
  const userPending = !user && loading && Boolean(getToken());
  // « Se connecter » réduit à son icône : le texte devient une info-bulle.
  const signInTitle = navMode === NAV_MODES.TIGHT || navMode === NAV_MODES.MINIMAL ? t("nav.signIn") : undefined;

  const onLanding = location.pathname === "/";

  const navItems = useMemo(
    () => NAV_ITEMS.map((item) => ({ ...item, label: t(`nav.${item.key}`) })),
    [t]
  );

  /* Scroll-spy : uniquement pertinent sur la Landing Page elle-même — les
     sections observées (celles des entrées avec anchorId, aujourd'hui le
     seul hero) n'existent nulle part ailleurs. Sur les autres pages,
     l'onglet actif est déterminé plus bas par la route réelle
     (useLocation), pas par ce scroll-spy. */
  useEffect(() => {
    if (!onLanding) return undefined;
    const sections = ANCHOR_ITEMS
      .map((item) => document.getElementById(item.anchorId))
      .filter(Boolean);
    if (sections.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length === 0) return;
        const match = ANCHOR_ITEMS.find((item) => item.anchorId === visible[0].target.id);
        if (match) setScrollSpyKey(match.key);
      },
      { rootMargin: "-40% 0px -50% 0px", threshold: [0, 0.25, 0.5, 0.75, 1] }
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [onLanding]);

  /* Onglet actif : scroll-spy sur la Landing Page, sinon la route réelle
     (préfixe de pathname — couvre aussi /offers/:id et /formations/:slug). */
  const activeKey = onLanding
    ? scrollSpyKey
    : NAV_ITEMS.find((item) => item.to !== "/" && location.pathname.startsWith(item.to))?.key ?? null;

  /* Mobile nav menu: outside-click to close + body scroll lock while open */
  useEffect(() => {
    if (!menuOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onClickOutside = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!userMenuOpen) return undefined;
    const onClickOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [userMenuOpen]);

  const handleAnchorClick = (item, e) => {
    e.preventDefault();
    if (onLanding) {
      setScrollSpyKey(item.key); // retour visuel immédiat, avant même le scroll
      scrollToSection(item.anchorId);
    } else {
      navigate(item.to, { state: { scrollTo: item.anchorId } });
    }
    setMenuOpen(false);
  };

  const dashboardRoute = user?.role === "admin" ? "/dashboard/admin" : "/dashboard/student";
  const avatarColor = getAvatarColor(user?.name || "");
  const handleLogout = () => {
    logout();
    setUserMenuOpen(false);
    setMenuOpen(false);
    navigate("/");
  };

  // Même taille que l'avatar : sert aussi à la mesure (sondes plus bas).
  const pendingAvatar = <span className="lp-user-avatar lp-user-avatar--pending" aria-hidden="true" />;

  const signInContent = (
    <>
      <FiLogIn size={16} className="lp-signin__icon" aria-hidden="true" />
      <span className="lp-signin__label">{t("nav.signIn")}</span>
    </>
  );

  const userMenu = user && (
    <div className="lp-user-menu-wrapper" ref={userMenuRef}>
      <button
        type="button"
        className="lp-user-avatar"
        style={{ background: avatarColor }}
        onClick={() => setUserMenuOpen((v) => !v)}
        aria-label={user.name || t("sidebar.defaultUserName")}
        aria-expanded={userMenuOpen}
      >
        {user.avatarUrl
          ? <img src={user.avatarUrl} alt="" className="lp-user-avatar__img" />
          : (user.name?.[0]?.toUpperCase() || "U")}
      </button>
      {userMenuOpen && (
        <div className="lp-user-dropdown">
          <div className="lp-user-dropdown__identity">
            <strong>{user.name}</strong>
            {user.email && <span>{user.email}</span>}
          </div>
          <Link to={dashboardRoute} onClick={() => setUserMenuOpen(false)}>
            {t(user.role === "admin" ? "dashboard.admin.title" : "dashboard.student.title")}
          </Link>
          <button type="button" onClick={handleLogout}>
            {t("sidebar.logout")}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <nav className={`lp-nav ${levelClassNames("lp-nav", navMode)}`} ref={navRef}>
      <div className="lp-nav__inner">
        <Link to="/" className="lp-nav__logo">
          <img src="/favicon.png" alt="" className="lp-nav__logo-icon" />
          <BrandName className="lp-nav__brand" accentClassName="lp-accent" />
        </Link>

        <div className="lp-nav__links">
          <AnimatedNavBar
            items={navItems}
            activeKey={activeKey}
            onAnchorClick={handleAnchorClick}
            ready={navMeasured}
          />
        </div>

        <div className="lp-nav__actions">
          <LangFlags/>

          <button onClick={toggleTheme} className="lp-theme-btn" aria-label={t("landing.themeToggleAriaLabel")}>
            {theme === "light" ? <FiMoon size={16} /> : <FiSun size={16} />}
          </button>

          {user ? (menuOpen ? null : userMenu) : userPending ? pendingAvatar : (
            <>
              <Link to="/login"    className="btn btn-ghost   lp-btn-sm lp-signin" title={signInTitle}>{signInContent}</Link>
              <Link to="/register" className="btn btn-primary lp-btn-sm">{t("nav.signUp")}</Link>
            </>
          )}

          <button
            className="fp-hamburger"
            aria-label={t("landing.menuAriaLabel")}
            aria-expanded={menuOpen}
            onClick={() => {
              setUserMenuOpen(false);
              setMenuOpen((v) => !v);
            }}
          >
            <span /><span /><span />
          </button>
        </div>
      </div>

      {/* Off-screen probes: exact, unwrapped copies of the row above, one per
          measured layout (NAV_MEASURED_LEVELS), used only to measure
          the width each would need. Invisible (not display:none, so they
          still lay out) and inert — see useAdaptiveNav. */}
      {NAV_MEASURED_LEVELS.map((level, i) => (
        <div
          key={level}
          className={`lp-nav__probe ${levelClassNames("lp-nav__probe", level)}`}
          ref={(el) => { navProbesRef.current[i] = el; }}
          aria-hidden="true"
        >
          <span className="lp-nav__logo">
            <img src="/favicon.png" alt="" className="lp-nav__logo-icon" />
            <BrandName className="lp-nav__brand" accentClassName="lp-accent" />
          </span>
          <div className="lp-nav__links">
            <AnimatedNavBarProbe items={navItems} activeKey={activeKey} />
          </div>
          <div className="lp-nav__actions">
            <LangFlags/>
            <span className="lp-theme-btn">{theme === "light" ? <FiMoon size={16} /> : <FiSun size={16} />}</span>
            {user || userPending
              ? pendingAvatar
              : <>
                  <span className="btn btn-ghost   lp-btn-sm lp-signin">{signInContent}</span>
                  <span className="btn btn-primary lp-btn-sm">{t("nav.signUp")}</span>
                </>}
          </div>
        </div>
      ))}

      {menuOpen && (
        <div className="fp-mobile-menu">
          {navItems.map((item) => (
            <Link
              key={item.key}
              to={item.to}
              className="fp-mobile-link"
              onClick={item.anchorId ? (e) => handleAnchorClick(item, e) : () => setMenuOpen(false)}
            >
              {item.label}
            </Link>
          ))}
          <div className="fp-mobile-actions">
            {user ? userMenu : (
              <>
                <Link to="/login"    className="btn btn-ghost   lp-btn-sm" onClick={() => setMenuOpen(false)}>{t("nav.signIn")}</Link>
                <Link to="/register" className="btn btn-primary lp-btn-sm" onClick={() => setMenuOpen(false)}>{t("nav.signUp")}</Link>
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
