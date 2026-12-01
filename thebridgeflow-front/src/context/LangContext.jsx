import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { LangContext } from "./langContext.js";
import { SUPPORTED_LANGS, storeLang } from "../i18n/index.js";

export function LangProvider({ children }) {
  const { i18n } = useTranslation();
  // Valeur initiale : la langue déjà chargée par i18n (main.jsx attend ses
  // textes avant le premier rendu). <html lang dir> est géré par i18n/index.js.
  const [lang, setLang] = useState(() => i18n.resolvedLanguage || i18n.language || "fr");

  // Garde le contexte aligné si la langue change ailleurs que par changeLang.
  useEffect(() => {
    const sync = (l) => setLang(l);
    i18n.on("languageChanged", sync);
    return () => i18n.off("languageChanged", sync);
  }, [i18n]);

  // i18n d'abord : l'anglais et l'arabe sont chargés à la demande, l'ancienne
  // langue reste affichée jusqu'à ce que les nouveaux textes soient prêts.
  const changeLang = (l) => {
    if (!SUPPORTED_LANGS.includes(l)) return Promise.resolve();
    return i18n.changeLanguage(l).then(() => {
      setLang(l);
      storeLang(l);
    });
  };

  return (
    <LangContext.Provider value={{ lang, changeLang }}>
      {children}
    </LangContext.Provider>
  );
}
