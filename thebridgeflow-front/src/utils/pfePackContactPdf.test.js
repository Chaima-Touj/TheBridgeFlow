import test from "node:test";
import assert from "node:assert/strict";
import { getPfePackContactPdfProblems, parsePfePackContactPages } from "./pfePackContactPdf.js";

test("parses contact fields and keeps optional details blank", () => {
  const contacts = parsePfePackContactPages([
    `Eya Kouil eya.kouil@gmail.com 44690267
Hana Bouyacha hana.bouyacha@sesame.com.tn
Oumayma Nefzi 56556340
ayan.mloukz@sesame.com.tn 52433258`,
  ]);

  assert.deepEqual(contacts, [
    { fullName: "Eya Kouil", email: "eya.kouil@gmail.com", phone: "44690267", university: "" },
    { fullName: "Hana Bouyacha", email: "hana.bouyacha@sesame.com.tn", phone: "", university: "" },
    { fullName: "Oumayma Nefzi", email: "", phone: "56556340", university: "" },
    { fullName: "", email: "ayan.mloukz@sesame.com.tn", phone: "52433258", university: "" },
  ]);
});

test("keeps institution details and joins wrapped university references", () => {
  const contacts = parsePfePackContactPages([
    `Akhsay Latifa latyfaakhsay@gmail.com Sesame
University (réf.
LP 6140583)
Nadia Akhsay nadia.akhsay@sesame.com.tn Réf. LP
23803114`,
  ]);

  assert.deepEqual(contacts, [
    {
      fullName: "Akhsay Latifa",
      email: "latyfaakhsay@gmail.com",
      phone: "",
      university: "Sesame University (réf. LP 6140583)",
    },
    {
      fullName: "Nadia Akhsay",
      email: "nadia.akhsay@sesame.com.tn",
      phone: "",
      university: "Réf. LP 23803114",
    },
  ]);
});

test("does not mistake university reference numbers for phone numbers", () => {
  const contacts = parsePfePackContactPages([
    `Nour Kacem nour.kacem@sesame.com.tn 44195853 Cyber
Nadia Akhsay nadia.akhsay@sesame.com.tn Réf. LP 23803114`,
  ]);

  assert.equal(contacts[0].phone, "44195853");
  assert.equal(contacts[0].university, "Cyber");
  assert.equal(contacts[1].phone, "");
  assert.equal(contacts[1].university, "Réf. LP 23803114");
});

test("ignores page numbers and small numeric continuations", () => {
  assert.deepEqual(parsePfePackContactPages(["Page 2\n24"]), []);
});

test("skips French table headers and accepts contacts with partial details", () => {
  const contacts = parsePfePackContactPages([
    `Nom & Prénom Email Téléphone Université PFE / Summer Camp
Fatma Bechiekh fbechiekh@example.com 96326837 TBS
93661180 TBS
nour@example.com
Arwa Sbei PFE
Sara Abassi 28819401 TBS summer camp
Ela Chair 55117397 PFE
`,
  ]);
  assert.deepEqual(contacts, [
    { fullName: "Fatma Bechiekh", email: "fbechiekh@example.com", phone: "96326837", university: "TBS" },
    { fullName: "", email: "", phone: "93661180", university: "TBS" },
    { fullName: "", email: "nour@example.com", phone: "", university: "" },
    { fullName: "Arwa Sbei", email: "", phone: "", university: "", program: "pfe-pack" },
    { fullName: "Sara Abassi", email: "", phone: "28819401", university: "TBS", program: "summer-camp" },
    { fullName: "Ela Chair", email: "", phone: "55117397", university: "", program: "pfe-pack" },
  ]);
  assert.deepEqual(getPfePackContactPdfProblems(contacts), []);
});

test("flags rows with no usable name, email or phone and malformed optional values", () => {
  assert.deepEqual(getPfePackContactPdfProblems([
    { fullName: "", email: "", phone: "", university: "Sesame" },
    { fullName: "", email: "invalid", phone: "", university: "" },
    { fullName: "", email: "", phone: "123", university: "" },
  ]), [
    { index: 0, missing: ["fullName", "email", "phone"] },
    { index: 1, missing: ["email"] },
    { index: 2, missing: ["phone"] },
  ]);
});
