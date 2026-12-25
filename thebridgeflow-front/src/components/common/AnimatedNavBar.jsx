import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import "./AnimatedNavBar.css";

/**
 * AnimatedNavBar — pilule des liens avec pastille animée sur l'onglet actif
 * (dégradé bleu + glow) et point lumineux qui rebondit au-dessus.
 * Adapté d'un composant de référence Next.js/Tailwind vers React Router +
 * CSS pur (le projet n'utilise pas Tailwind) — l'animation reste portée par
 * framer-motion (déjà une dépendance du projet).
 *
 * Chaque item est toujours un vrai <Link> (clic droit / nouvel onglet /
 * accessibilité) — items[].anchorId marque ceux qui, en plus de leur route
 * `to`, peuvent aussi cibler une section en scroll fluide : le parent
 * (SiteNavbar) décide via onAnchorClick s'il faut scroller sur place ou
 * naviguer puis scroller après montage (selon la route actuelle).
 *
 * items: [{ key, label, to, anchorId? }]
 * ready: false tant que le niveau de la barre n'est pas mesuré — la pastille
 *   n'est posée qu'ensuite, sinon elle glisserait depuis une place provisoire.
 *
 * Tailles et espacements viennent des variables --nav-* posées par le parent
 * pour chaque niveau (voir SiteNavbar.css et useAdaptiveNav).
 */
export default function AnimatedNavBar({ items, activeKey, onAnchorClick, ready = true }) {
  return (
    <div className="anb-pill">
      {items.map((item) => {
        const isActive = item.key === activeKey;

        return (
          <Link
            key={item.key}
            to={item.to}
            className={`anb-item ${isActive ? "anb-item--active" : ""}`}
            aria-current={isActive ? "page" : undefined}
            onClick={item.anchorId ? (e) => onAnchorClick(item, e) : undefined}
          >
            {isActive && ready && (
              <motion.span
                layoutId="anb-active-pill"
                className="anb-item__pill"
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
              />
            )}
            {isActive && ready && (
              <motion.span
                layoutId="anb-active-dot"
                className="anb-item__dot-wrap"
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
              >
                <motion.span
                  className="anb-item__dot"
                  animate={{ y: [0, -5, 0] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
                />
              </motion.span>
            )}
            <span className="anb-item__label">{item.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

/**
 * Clone statique (mêmes classes, sans les couches d'animation) utilisé
 * uniquement pour la mesure de largeur par useAdaptiveNav — même principe
 * que le reste de la sonde .lp-nav__probe (spans inertes, pas de vrais
 * Link ni de calques motion dupliqués).
 *
 * Un onglet actif, plus large que les autres, est toujours compté : sur une
 * page absente du menu (/contact...), la barre garde le même niveau.
 */
export function AnimatedNavBarProbe({ items, activeKey }) {
  const widestKey = activeKey ?? items[0]?.key;
  return (
    <div className="anb-pill">
      {items.map((item) => (
        <span
          key={item.key}
          className={`anb-item ${item.key === widestKey ? "anb-item--active" : ""}`}
        >
          <span className="anb-item__label">{item.label}</span>
        </span>
      ))}
    </div>
  );
}
