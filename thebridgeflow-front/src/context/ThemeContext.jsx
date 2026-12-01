import { createContext, useContext, useState, useLayoutEffect } from "react";

const ThemeContext = createContext(null);

// localStorage peut être bloqué (navigation privée stricte, cookies
// désactivés) : le thème clair s'applique alors sans faire planter l'app.
function readStoredTheme() {
  try {
    return localStorage.getItem("theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(readStoredTheme);

  // Avant l'affichage (layout effect) : pas d'image claire furtive en mode sombre.
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("theme", theme);
    } catch {
      // stockage indisponible : le thème vaut pour cette visite
    }
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === "light" ? "dark" : "light"));

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => useContext(ThemeContext);
