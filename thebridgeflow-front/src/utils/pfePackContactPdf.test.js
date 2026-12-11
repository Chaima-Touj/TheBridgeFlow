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

test("flags PDF rows missing any required student contact field", () => {
  assert.deepEqual(getPfePackContactPdfProblems([
    { fullName: "Eya Kouil", email: "eya@example.com", phone: "44690267", university: "Sesame" },
    { fullName: "Hana", email: "hana@example.com", phone: "", university: "" },
  ]), [
    { index: 1, missing: ["fullName", "phone", "university"] },
  ]);
});
