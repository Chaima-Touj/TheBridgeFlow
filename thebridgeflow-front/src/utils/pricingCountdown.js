// L'ancre commune garde le même cycle de 72 h pour tous les visiteurs.
export const PRICING_COUNTDOWN_START_MS = Date.parse("2026-12-07T10:03:00+01:00");
export const PRICING_COUNTDOWN_CYCLE_MS = 3 * 24 * 60 * 60 * 1000;

export function getPricingCountdown(now = Date.now()) {
  const elapsed = Math.max(0, now - PRICING_COUNTDOWN_START_MS);
  const elapsedInCycle = elapsed % PRICING_COUNTDOWN_CYCLE_MS;
  const totalSeconds = Math.ceil((PRICING_COUNTDOWN_CYCLE_MS - elapsedInCycle) / 1000);

  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}
