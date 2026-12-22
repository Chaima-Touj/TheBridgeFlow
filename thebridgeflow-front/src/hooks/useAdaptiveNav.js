import { useState, useLayoutEffect } from "react";
import { pickNavMode, NAV_MODES, NAV_MEASURED_LEVELS } from "../utils/adaptiveNavMode.js";

/**
 * Picks the richest nav layout that still fits its available width, using
 * the real rendered width of one off-screen probe clone per layout instead
 * of fixed viewport breakpoints — so each switch happens exactly when the
 * content stops fitting (longer translations, RTL, browser zoom, OS display
 * scaling, capped row width on large screens...), never at an arbitrary px
 * value that can either clip the desktop nav or drop to the hamburger while
 * there was still room.
 *
 * Levels, widest first: see NAV_MEASURED_LEVELS ("full" → "compact" →
 * "tight" → "minimal"), then "collapsed" (hamburger menu) when none fits.
 *
 * @param {React.RefObject} containerRef ref on the row that defines the
 *   available width (e.g. .lp-nav__inner); its end padding counts as
 *   usable room, its start padding does not
 * @param {React.RefObject} probesRef ref holding an array of hidden,
 *   absolutely positioned clones of the row (laid out on one line), one per
 *   level of NAV_MEASURED_LEVELS, in the same order
 * @param {Array} deps extra dependencies that should trigger a remeasure
 *   (e.g. [lang] since translated labels change length)
 * @returns {"full" | "compact" | "tight" | "minimal" | "collapsed"}
 */
export function useAdaptiveNav(containerRef, probesRef, deps = []) {
  const [mode, setMode] = useState(NAV_MODES.FULL);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const probes = NAV_MEASURED_LEVELS.map((_, i) => probesRef.current?.[i]);
    if (!container || probes.some((probe) => !probe)) return undefined;

    const measure = () => {
      // The content starts after the row's start padding and may run up to
      // the row's end edge (eating its end padding when space is tight), but
      // never past it — so nothing is ever clipped at the screen edge. No
      // anti-flicker margin is needed: neither the row's width nor the
      // probes' widths depend on the mode picked here, so there is no
      // feedback loop to oscillate.
      const startPadding = parseFloat(getComputedStyle(container).paddingInlineStart) || 0;
      const available = container.clientWidth - startPadding;
      setMode(pickNavMode(available, probes.map((probe) => probe.scrollWidth)));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    // Also observe the probes themselves: their natural width can change
    // after mount independently of the container (e.g. i18next translations
    // still loading on first paint, async web font swap, active item change)
    // — without this, a resize of a probe alone would never trigger a
    // remeasure and the mode could get stuck on a stale, too-early reading.
    probes.forEach((probe) => ro.observe(probe));
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return mode;
}
