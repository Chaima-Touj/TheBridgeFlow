import { useState, useLayoutEffect } from "react";
import { pickNavMode, NAV_MODES, NAV_MEASURED_LEVELS } from "../utils/adaptiveNavMode.js";

/**
 * Picks the richest nav layout allowed for the viewport that still fits its
 * available width, using the real rendered width of one off-screen probe
 * clone per layout — so a layout is dropped exactly when its content stops
 * fitting (longer translations, RTL, browser zoom, OS display scaling...),
 * never at an arbitrary px value that can either clip the desktop nav or
 * drop to the hamburger while there was still room.
 *
 * Levels, widest first: see NAV_MEASURED_LEVELS, then "collapsed" (hamburger
 * menu) when none fits.
 *
 * @param {React.RefObject} barRef ref on the full-width bar. Its width must
 *   not depend on the mode picked here (feedback loop)
 * @param {React.RefObject} probesRef ref holding an array of hidden,
 *   absolutely positioned clones of the row (laid out on one line, own
 *   padding included), one per level of NAV_MEASURED_LEVELS, in the same order
 * @param {Array} deps extra dependencies that should trigger a remeasure
 *   (e.g. [lang] since translated labels change length)
 * @returns {"large" | "medium" | "small" | "tight" | "minimal" | "collapsed"}
 */
export function useAdaptiveNav(barRef, probesRef, deps = []) {
  const [mode, setMode] = useState(NAV_MODES.LARGE);

  useLayoutEffect(() => {
    const bar = barRef.current;
    const probes = NAV_MEASURED_LEVELS.map((_, i) => probesRef.current?.[i]);
    if (!bar || probes.some((probe) => !probe)) return undefined;

    // Exact (sub-pixel) widths: scrollWidth/clientWidth are rounded, which is
    // enough to keep a row that is half a pixel too wide.
    const widthOf = (element) => element.getBoundingClientRect().width;
    const measure = () => {
      setMode(pickNavMode(widthOf(bar), probes.map(widthOf), window.innerWidth));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(bar);
    // Also observe the probes themselves: their natural width can change
    // after mount independently of the bar (e.g. i18next translations
    // still loading on first paint, async web font swap, user signing in)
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
