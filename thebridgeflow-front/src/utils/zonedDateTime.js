function getZonedParts(value, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map(({ type, value: partValue }) => [type, partValue]));
}

export function getZonedDateTimeInputs(value, timeZone) {
  const parts = getZonedParts(value, timeZone);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

export function zonedDateTimeToDate(date, time, timeZone) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dateMatch || !timeMatch) throw new RangeError("Choose a valid date and time.");

  const [, year, month, day] = dateMatch.map(Number);
  const [, hour, minute] = timeMatch.map(Number);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const targetDate = new Date(targetAsUtc);
  if (
    targetDate.getUTCFullYear() !== year
    || targetDate.getUTCMonth() !== month - 1
    || targetDate.getUTCDate() !== day
    || hour > 23
    || minute > 59
  ) {
    throw new RangeError("Choose a valid date and time.");
  }

  let timestamp = targetAsUtc;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = getZonedParts(new Date(timestamp), timeZone);
    const representedAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
    );
    const adjustment = targetAsUtc - representedAsUtc;
    if (adjustment === 0) return new Date(timestamp);
    timestamp += adjustment;
  }

  throw new RangeError("This date and time does not exist in the selected timezone.");
}
