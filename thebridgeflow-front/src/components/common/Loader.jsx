import { useTranslation } from "react-i18next";
import "./Loader.css";

// role="status" : sans libellé visible, un texte masqué annonce le
// chargement aux lecteurs d'écran (et nomme un bouton qui ne contient que
// ce loader).
export default function Loader({ size = "md", label, className = "" }) {
  const { t } = useTranslation();
  return (
    <div className={`tbf-loader tbf-loader--${size} ${className}`} role="status" aria-live="polite">
      <span className="tbf-loader__mark">
        <span className="tbf-loader__ring" />
        <img src="/favicon.png" alt="" className="tbf-loader__logo" />
      </span>
      {label
        ? <p className="tbf-loader__label">{label}</p>
        : <span className="sr-only">{t("common.loading")}</span>}
    </div>
  );
}
