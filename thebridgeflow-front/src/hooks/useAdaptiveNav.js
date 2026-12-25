import { useState, useLayoutEffect } from "react";
import { BREAKPOINTS } from "../constants/breakpoints.js";
import { navRoom, pickNavMode, NAV_MODES, NAV_MEASURED_LEVELS } from "../utils/adaptiveNavMode.js";

// Every public page mounts its own bar: starting from the last measured mode
// keeps the bar (and the active link animation) steady from page to page.
let lastMode = null;
let widestScrollbar = 0;

// Before the very first measure, only the bar height matters: a guess close to
// the real switch avoids changing it on screen.
function initialState() {
  const guess = window.innerWidth >= BREAKPOINTS.xxxl ? NAV_MODES.SMALL : NAV_MODES.COLLAPSED;
  return { mode: lastMode ?? guess, measured: lastMode !== null };
}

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
 * @returns {{ mode: string, measured: boolean }} one of NAV_MODES, and whether
 *   it comes from a real measure (false only on the very first render)
 */
export function useAdaptiveNav(barRef, probesRef, deps = []) {
  const [state, setState] = useState(initialState);

  useLayoutEffect(() => {
    const bar = barRef.current;
    const probes = NAV_MEASURED_LEVELS.map((_, i) => probesRef.current?.[i]);
    if (!bar || probes.some((probe) => !probe)) return undefined;

    // Exact (sub-pixel) widths: scrollWidth/clientWidth are rounded, which is
    // enough to keep a row that is half a pixel too wide.
    const widthOf = (element) => element.getBoundingClientRect().width;
    const measure = () => {
      const barWidth = widthOf(bar);
      if (!barWidth) return; // hidden (print...): nothing to measure
      const viewport = Math.max(window.innerWidth, barWidth);
      const { room, widest } = navRoom(barWidth, viewport, widestScrollbar);
      const mode = pickNavMode(room, probes.map(widthOf), viewport);
      widestScrollbar = widest;
      lastMode = mode;
      setState((prev) => (prev.measured && prev.mode === mode ? prev : { mode, measured: true }));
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

  return state;
}
