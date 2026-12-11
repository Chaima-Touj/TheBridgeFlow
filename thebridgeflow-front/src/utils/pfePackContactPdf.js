const EMAIL_PATTERN = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_PATTERN = /(?:\+?216[\s()./-]*)?\d(?:[\s()./-]*\d){7}/g;
const REFERENCE_PATTERN = /\b(?:r[eé]f(?:[eé]rence)?\.?\s*(?:LP\s*)?|LP\s*)\d{5,}\b/gi;
const CONTINUATION_PATTERN = /\b(?:university|universit[eé]|facult[eé]|faculty|institut|school|campus|r[eé]f|ref|lp|aiesec|cyber|full\s*stack|whatsapp|sesame)\b/i;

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

export function parsePfePackContactPages(pages) {
  if (!Array.isArray(pages)) return [];
  const contacts = [];

  for (const page of pages) {
    for (const rawLine of String(page || "").split(/\r?\n/)) {
      const line = clean(rawLine);
      if (!line || /^page\s+\d+\b/i.test(line) || /^name\s+email\b/i.test(line)) continue;

      const email = line.match(EMAIL_PATTERN)?.[0] || "";
      const phoneMatch = findPhone(line, email);
      const previous = contacts[contacts.length - 1];

      if (!email && /^\d{5,}$/.test(line) && previous && !previous.phone && /\b(?:r[eé]f|ref|lp)\b/i.test(previous.university)) {
        appendUniversity(previous, line);
        continue;
      }

      if (!email && !phoneMatch) {
        if (previous && CONTINUATION_PATTERN.test(line)) {
          appendUniversity(previous, line);
          continue;
        }
        if (/^\d{1,4}$/.test(line)) continue;
        contacts.push({ fullName: line, email: "", phone: "", university: "" });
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
      university = clean(university);

      contacts.push({
        fullName,
        email: email.toLowerCase(),
        phone: phoneMatch?.value || "",
        university,
      });
    }
  }

  return contacts.filter((contact) => contact.fullName || contact.email || contact.phone);
}

export function getPfePackContactPdfProblems(contacts) {
  if (!Array.isArray(contacts)) return [];
  return contacts.flatMap((contact, index) => {
    const missing = [];
    if (String(contact?.fullName || "").trim().split(/\s+/).filter(Boolean).length < 2) missing.push("fullName");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contact?.email || "").trim())) missing.push("email");
    const phoneDigits = String(contact?.phone || "").replace(/\D/g, "");
    if (phoneDigits.length < 8 || phoneDigits.length > 15) missing.push("phone");
    if (!String(contact?.university || "").trim()) missing.push("university");
    return missing.length ? [{ index, missing }] : [];
  });
}
