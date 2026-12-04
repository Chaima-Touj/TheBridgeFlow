const GENERIC_PHASE = /^(?:month|mois|level)\s*\d+$/i;

function truncateAtWord(text, maxLength) {
  if (text.length <= maxLength) return text;
  const limit = Math.max(1, maxLength - 1);
  const shortened = text.slice(0, limit);
  const lastSpace = shortened.lastIndexOf(" ");
  const cleanEnd = lastSpace >= limit * 0.6 ? lastSpace : limit;
  return `${shortened.slice(0, cleanEnd).trimEnd()}…`;
}

export function truncateCurriculumContent(content, maxLength = 70) {
  if (typeof content !== "string") return "";
  const segments = content.split(/\s+–\s+/).map((segment) => segment.trim()).filter(Boolean);
  if (!segments.length) return "";

  let text = "";
  let included = 0;
  for (const segment of segments) {
    const candidate = text ? `${text} – ${segment}` : segment;
    if (candidate.length > maxLength) break;
    text = candidate;
    included += 1;
  }

  if (included === segments.length) return text;
  if (!text) return truncateAtWord(segments[0], maxLength);
  if (text.length >= maxLength) return `${truncateAtWord(text, maxLength - 1)}…`;
  return `${text}…`;
}

export function buildCurriculumMonths(weeks) {
  if (!Array.isArray(weeks)) return [];

  return [1, 2]
    .map((month) => {
      const monthWeeks = weeks
        .filter((week) => {
          const number = Number(week?.week);
          return Number.isInteger(number) && number > 0 && Math.ceil(number / 4) === month;
        })
        .sort((a, b) => Number(a.week) - Number(b.week));

      const phases = monthWeeks.map((week) => (typeof week.phase === "string" ? week.phase.trim() : ""));
      const firstPhase = phases[0] || "";
      const samePhase = firstPhase
        && phases.every((phase) => phase === firstPhase)
        && !GENERIC_PHASE.test(firstPhase);

      return {
        month,
        phase: samePhase ? firstPhase : "",
        weeks: monthWeeks.map((week) => ({
          ...week,
          content: truncateCurriculumContent(week.content),
        })),
      };
    })
    .filter((month) => month.weeks.length > 0);
}
