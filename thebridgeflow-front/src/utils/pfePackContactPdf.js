const EMAIL_PATTERN = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_PATTERN = /(?:\+?216[\s()./-]*)?\d(?:[\s()./-]*\d){7}/g;
const PROGRAM_PATTERN = /\s+(summer\s+camp|pfe)\s*$/i;
const REFERENCE_PATTERN = /\b(?:r[eé]f(?:[eé]rence)?\.?\s*(?:LP\s*)?|LP\s*)\d{5,}\b/gi;
const CONTINUATION_PATTERN = /\b(?:university|universit[eé]|facult[eé]|faculty|institut|school|campus|r[eé]f|ref|lp|aiesec|cyber|full\s*stack|whatsapp|sesame)\b/i;
const HEADER_PATTERN = /^(?:nom\s*(?:&|et)\s*pr[ée]nom|name)\s+email\b/i;

const clean = (value) => String(value || "")
  .replace(/\u00a0/g, " ")
  .replace(/[|,;]+/g, " ")
  .replace(/\s+/g, " ")
  .trim();

function findPhone(line, email) {
  const withoutEmail = line.replace(email || "", (value) => " ".repeat(value.length));
  const searchable = withoutEmail.replace(REFERENCE_PATTERN, (value) => " ".repeat(value.length));
  for (const match of searchable.matchAll(PHONE_PATTERN)) {
    const start = match.index;
    const end = start + match[0].length;
    if (/[a-z\d]/i.test(searchable[start - 1] || "") || /[a-z\d]/i.test(searchable[end] || "")) continue;
    const digits = match[0].replace(/\D/g, "");
    if (digits.length >= 7 && digits.length <= 15) return { start, value: match[0].trim() };
  }
  return null;
}

function appendUniversity(contact, value) {
  const addition = clean(value);
  if (!addition) return;
  contact.university = clean([contact.university, addition].filter(Boolean).join(" "));
}

function splitProgramMarker(value) {
  const text = String(value || "");
  const match = text.match(PROGRAM_PATTERN);
  if (!match) return { text: clean(text), program: "" };
  return {
    text: clean(text.slice(0, match.index)),
    program: match[1].toLowerCase() === "pfe" ? "pfe-pack" : "summer-camp",
  };
}

export function parsePfePackContactPages(pages) {
  if (!Array.isArray(pages)) return [];
  const contacts = [];

  for (const page of pages) {
    for (const rawLine of String(page || "").split(/\r?\n/)) {
      const line = clean(rawLine);
      if (!line || /^page\s+\d+\b/i.test(line) || HEADER_PATTERN.test(line)) continue;

      const email = line.match(EMAIL_PATTERN)?.[0] || "";
      const phoneMatch = findPhone(line, email);
      const previous = contacts[contacts.length - 1];

      if (!email && /^\d{5,}$/.test(line) && previous && !previous.phone && /\b(?:r[eé]f|ref|lp)\b/i.test(previous.university)) {
        appendUniversity(previous, line);
        continue;
      }

      if (!email && !phoneMatch) {
        const marker = splitProgramMarker(line);
        if (!marker.text && marker.program && previous) {
          previous.program = marker.program;
          continue;
        }
        if (previous && CONTINUATION_PATTERN.test(marker.text)) {
          appendUniversity(previous, marker.text);
          if (marker.program) previous.program = marker.program;
          continue;
        }
        if (/^\d{1,4}$/.test(marker.text)) continue;
        contacts.push({
          fullName: marker.text,
          email: "",
          phone: "",
          university: "",
          ...(marker.program ? { program: marker.program } : {}),
        });
        continue;
      }

      const firstFieldStart = Math.min(
        email ? line.indexOf(email) : Number.POSITIVE_INFINITY,
        phoneMatch?.start ?? Number.POSITIVE_INFINITY,
      );
      const fullName = clean(line.slice(0, firstFieldStart));
      let university = line.slice(firstFieldStart);
      if (email) university = university.replace(email, " ");
      if (phoneMatch) university = university.replace(phoneMatch.value, " ");
      const marker = splitProgramMarker(university);
      university = marker.text;

      contacts.push({
        fullName,
        email: email.toLowerCase(),
        phone: phoneMatch?.value || "",
        university,
        ...(marker.program ? { program: marker.program } : {}),
      });
    }
  }

  return contacts.filter((contact) => contact.fullName || contact.email || contact.phone);
}

export function getPfePackContactPdfProblems(contacts) {
  if (!Array.isArray(contacts)) return [];
  return contacts.flatMap((contact, index) => {
    const missing = [];
    const fullName = String(contact?.fullName || "").trim();
    const email = String(contact?.email || "").trim();
    const phone = String(contact?.phone || "").trim();
    const phoneDigits = String(contact?.phone || "").replace(/\D/g, "");
    if (!fullName && !email && !phone) missing.push("fullName", "email", "phone");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) missing.push("email");
    if (phone && (phoneDigits.length < 6 || phoneDigits.length > 15)) missing.push("phone");
    return missing.length ? [{ index, missing }] : [];
  });
}
