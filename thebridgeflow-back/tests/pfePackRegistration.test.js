import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { validatePfePackRegistration } from "../utils/validatePfePackRegistration.js";
import { normalizePfePackImportedContacts } from "../utils/pfePackImport.js";
import PfePackRegistration from "../models/pfePackRegistration.model.js";
import {
  createPfePackRegistration, createAdminPfePackRegistration, getPfePackRegistrations, importPfePackRegistrations, serializePfePackRegistration, updatePfePackRegistrationStatus,
  getPfePackRegistrationById, schedulePfePackCallback, updateAdminPfePackRegistration,
} from "../controllers/pfePackRegistration.controller.js";

const validInput = {
  firstName: "  Sara ",
  lastName: " Ben Ali ",
  phone: "+216 20 000 000",
  email: "SARA@example.com",
  university: " Université de Tunis ",
  city: " Tunis ",
  technologies: [" React ", "Node.js", "React"],
  locationMode: "onsite",
  preferredLocation: "LAC1 – Tunis",
  consentConfirmed: true,
  subject: "Application de gestion",
};

const minimalInput = { fullName: " Amel Ben Salah ", phone: " 20 111 222 ", consentConfirmed: true };
const futureAppointment = () => new Date(Date.now() + 86_400_000).toISOString();

test("normalizes a valid Pack PFE request", () => {
  assert.deepEqual(validatePfePackRegistration(validInput), {
    ...validInput,
    fullName: "Sara Ben Ali",
    firstName: "Sara",
    lastName: "Ben Ali",
    email: "sara@example.com",
    university: "Université de Tunis",
    city: "Tunis",
    technologies: ["React", "Node.js"],
    consentConfirmed: true,
    program: "pfe-pack",
    subject: "Application de gestion",
  });
});

test("rejects malformed or incomplete registration fields", () => {
  for (const input of [
    { ...validInput, fullName: " " },
    { ...validInput, phone: " " },
    { ...validInput, email: "not-an-email" },
    { ...validInput, technologies: Array.from({ length: 21 }, (_, index) => `Tech ${index}`) },
    { ...validInput, technologies: "React" },
    { ...validInput, locationMode: "hybrid" },
    { ...validInput, subject: "x".repeat(3001) },
  ]) {
    assert.throws(() => validatePfePackRegistration(input), { statusCode: 400 });
  }
});

test("full name, phone and contact confirmation are required; other details may be omitted", async () => {
  const result = validatePfePackRegistration(minimalInput);
  assert.equal(result.fullName, "Amel Ben Salah");
  assert.equal(result.phone, "20 111 222");
  assert.equal(result.email, "");
  assert.equal(result.university, "");
  assert.equal(result.city, "");
  assert.deepEqual(result.technologies, []);
  assert.equal(result.locationMode, "");
  assert.equal(result.consentConfirmed, true);
  await new PfePackRegistration(result).validate();
});

test("contact confirmation must be explicitly checked", () => {
  for (const consentConfirmed of [undefined, false, "true"]) {
    const input = { ...minimalInput, consentConfirmed };
    if (consentConfirmed === undefined) delete input.consentConfirmed;
    assert.throws(
      () => validatePfePackRegistration(input),
      { statusCode: 400 },
      `consentConfirmed=${String(consentConfirmed)}`,
    );
  }
});

test("legacy first and last-name submissions remain accepted", () => {
  const result = validatePfePackRegistration({ firstName: " Sara ", lastName: " Ben Ali ", phone: "20 000 000", consentConfirmed: true });
  assert.equal(result.fullName, "Sara Ben Ali");
  assert.equal(result.firstName, "Sara");
  assert.equal(result.lastName, "Ben Ali");
});

test("a proposed future appointment is stored with its validated timezone", async () => {
  const appointmentAt = futureAppointment();
  const result = validatePfePackRegistration({
    ...minimalInput,
    appointmentAt,
    appointmentTimeZone: "Africa/Tunis",
  });
  assert.equal(result.appointmentAt.toISOString(), appointmentAt);
  assert.equal(result.appointmentTimeZone, "Africa/Tunis");
  await new PfePackRegistration(result).validate();

  for (const appointment of [
    { appointmentAt },
    { appointmentAt: "not-a-date", appointmentTimeZone: "Africa/Tunis" },
    { appointmentAt: new Date(Date.now() - 86_400_000).toISOString(), appointmentTimeZone: "Africa/Tunis" },
    { appointmentAt, appointmentTimeZone: "Not/A_Timezone" },
  ]) {
    assert.throws(() => validatePfePackRegistration({ ...minimalInput, ...appointment }), { statusCode: 400 });
  }
});

test("optional technologies may be empty, for Pack PFE and Summer Camp", async () => {
  for (const program of ["pfe-pack", "summer-camp"]) {
    const result = validatePfePackRegistration({ ...minimalInput, program, technologies: [] });
    assert.deepEqual(result.technologies, []);
    assert.equal(result.program, program);
    await new PfePackRegistration(result).validate();
  }
  // Les doublons sont toujours fusionnés lorsqu'une ou plusieurs technologies sont renseignées.
  assert.deepEqual(validatePfePackRegistration({ ...validInput, technologies: ["React", "React"] }).technologies, ["React"]);
});

test("remote requests do not keep an onsite location", () => {
  const result = validatePfePackRegistration({ ...validInput, locationMode: "remote", preferredLocation: "LAC1 – Tunis" });
  assert.equal(result.locationMode, "remote");
  assert.equal(result.preferredLocation, "");
});

test("accepts requests without a PFE subject", () => {
  const { subject, ...inputWithoutSubject } = validInput;
  assert.equal("subject" in validatePfePackRegistration(inputWithoutSubject), false);
});

test("imported contacts allow missing fields without inventing consent or application details", async () => {
  const [contact] = normalizePfePackImportedContacts([
    { fullName: "", email: "HANA@SESAME.COM.TN", phone: "", university: "Sesame University" },
  ]);
  assert.deepEqual(contact, {
    fullName: "",
    firstName: "",
    lastName: "",
    email: "hana@sesame.com.tn",
    phone: "",
    university: "Sesame University",
    city: "",
    program: "pfe-pack",
    source: "pdf-import",
    consentConfirmed: false,
  });
  const registration = new PfePackRegistration(contact);
  await registration.validate();
  assert.equal(registration.status, "new");
  assert.equal(registration.consentConfirmed, false);
});

test("imported contacts require a usable identifier and valid field values", () => {
  for (const contacts of [
    [],
    [{ fullName: "", email: "", phone: "", university: "University" }],
    [{ fullName: "Student", email: "not-an-email", phone: "" }],
    [{ fullName: "", email: "", phone: "123" }],
    [{ fullName: "x".repeat(162), email: "", phone: "" }],
    Array.from({ length: 501 }, () => ({ fullName: "Student", email: "", phone: "" })),
  ]) {
    assert.throws(() => normalizePfePackImportedContacts(contacts), { statusCode: 400 });
  }
});

test("manual admin entries require name, email, phone and university without inventing consent", async () => {
  const [contact] = normalizePfePackImportedContacts([{
    firstName: "Hana",
    lastName: "Bouyacha",
    email: "HANA@SESAME.COM.TN",
    phone: "+216 20 123 456",
    university: "Sesame University",
    city: "Tunis",
  }], { source: "admin-entry" });
  assert.equal(contact.source, "admin-entry");
  assert.equal(contact.fullName, "Hana Bouyacha");
  assert.equal(contact.consentConfirmed, false);
  assert.equal(contact.city, "Tunis");
  await new PfePackRegistration(contact).validate();
  const summerCamp = normalizePfePackImportedContacts([{
    firstName: "Hana",
    lastName: "Bouyacha",
    email: "hana@example.com",
    phone: "20123456",
    university: "Sesame",
  }], { source: "admin-entry", program: "summer-camp" });
  assert.equal(summerCamp[0].program, "summer-camp");
  const [optionalContact] = normalizePfePackImportedContacts([{}], { source: "admin-entry", allowEmpty: true });
  assert.equal(optionalContact.fullName, "");
  assert.equal(optionalContact.phone, "");
  await new PfePackRegistration(optionalContact).validate();

  for (const field of ["firstName", "lastName", "email", "phone", "university"]) {
    const invalid = { ...contact, [field]: "" };
    assert.throws(
      () => normalizePfePackImportedContacts([invalid], { source: "admin-entry" }),
      { statusCode: 400 },
      field,
    );
  }
  assert.throws(
    () => normalizePfePackImportedContacts([{ fullName: "Student", email: "", phone: "" }], { program: "unknown" }),
    { statusCode: 400 },
  );
});

/* ── Suivi des demandes (statut) ─────────────────────────────────────────── */
const adminId = new mongoose.Types.ObjectId();
const registrationId = new mongoose.Types.ObjectId();
// Demande enregistrée avant l'ajout du suivi : aucun champ de statut.
const storedRegistration = {
  _id: registrationId,
  firstName: "Sara",
  lastName: "Ben Ali",
  phone: "+216 20 000 000",
  email: "sara@example.com",
  university: "Université de Tunis",
  city: "Tunis",
  technologies: ["React", "Node.js"],
  locationMode: "onsite",
  preferredLocation: "LAC1 – Tunis",
  subject: "Application de gestion",
  consentConfirmed: true,
  createdAt: new Date("2026-11-20T09:30:00Z"),
  updatedAt: new Date("2026-11-20T09:30:00Z"),
  __v: 0,
};

test("a visitor can never set the follow-up status on the public form", () => {
  const result = validatePfePackRegistration({
    ...validInput,
    status: "confirmed",
    source: "pdf-import",
    statusUpdatedAt: "2026-01-01T00:00:00Z",
    statusUpdatedBy: adminId.toString(),
    _id: registrationId.toString(),
    createdAt: "2020-01-01T00:00:00Z",
  });
  for (const field of ["status", "source", "statusUpdatedAt", "statusUpdatedBy", "_id", "createdAt"]) {
    assert.equal(field in result, false, field);
  }
  // Une demande enregistrée avec ces données est donc « new ».
  const doc = new PfePackRegistration(result);
  assert.equal(doc.status, "new");
  assert.equal(doc.statusUpdatedAt, null);
  assert.equal(doc.statusUpdatedBy, null);
  assert.equal(doc.source, "form");
});

test("the model only accepts the shared follow-up statuses", async () => {
  const data = validatePfePackRegistration(validInput);
  await new PfePackRegistration({ ...data, status: "contacted" }).validate();
  const withContactNote = new PfePackRegistration({ ...data, contactNote: "  Échange avec l’étudiante  " });
  await withContactNote.validate();
  assert.equal(withContactNote.contactNote, "Échange avec l’étudiante");
  await assert.rejects(new PfePackRegistration({ ...data, contactNote: "x".repeat(501) }).validate(), { name: "ValidationError" });
  await new PfePackRegistration({ ...data, status: "callback" }).validate();
  await assert.rejects(new PfePackRegistration({ ...data, status: "archived" }).validate(), { name: "ValidationError" });
});

test("requests saved before the follow-up existed are serialised as new", () => {
  assert.equal(serializePfePackRegistration(storedRegistration).status, "new");
  assert.equal(serializePfePackRegistration({ ...storedRegistration, status: "unknown" }).status, "new");
  assert.equal(serializePfePackRegistration({ ...storedRegistration, status: null }).status, "new");
  assert.equal(serializePfePackRegistration({ ...storedRegistration, status: "confirmed" }).status, "confirmed");
  assert.equal(serializePfePackRegistration(storedRegistration).statusUpdatedAt, null);
});

test("the list item contains what the dashboard list needs, and nothing more", () => {
  assert.deepEqual(serializePfePackRegistration(storedRegistration), {
    _id: registrationId,
    fullName: "Sara Ben Ali",
    firstName: "Sara",
    lastName: "Ben Ali",
    email: "sara@example.com",
    phone: "+216 20 000 000",
    university: "Université de Tunis",
    city: "Tunis",
    technologies: ["React", "Node.js"],
    locationMode: "onsite",
    preferredLocation: "LAC1 – Tunis",
    appointmentAt: null,
    appointmentTimeZone: "",
    program: "pfe-pack",
    source: "form",
    status: "new",
    statusUpdatedAt: null,
    callbackAt: null,
    createdAt: storedRegistration.createdAt,
  });
});

test("the detail serialises the subject, appointment, consent and who changed the status", () => {
  const updatedAt = new Date("2026-11-21T10:00:00Z");
  const appointmentAt = new Date(Date.now() + 86_400_000);
  const detail = serializePfePackRegistration({
    ...storedRegistration,
    appointmentAt,
    appointmentTimeZone: "Africa/Tunis",
    status: "contacted",
    statusUpdatedAt: updatedAt,
    statusUpdatedBy: { _id: adminId, name: "Admin TBF", email: "admin@example.com", password: "hash" },
  }, { detail: true });
  assert.equal(detail.subject, "Application de gestion");
  assert.equal(detail.consentConfirmed, true);
  assert.equal(detail.status, "contacted");
  assert.equal(detail.statusUpdatedAt, updatedAt);
  assert.equal(detail.contactNote, "");
  assert.equal(detail.callbackNote, "");
  assert.equal(detail.callbackScheduledBy, null);
  assert.equal(detail.appointmentAt, appointmentAt);
  assert.equal(detail.appointmentTimeZone, "Africa/Tunis");
  assert.deepEqual(detail.statusUpdatedBy, { _id: adminId, name: "Admin TBF" });
  assert.equal("__v" in detail, false);
  assert.equal("updatedAt" in detail, false);

  // Jamais modifié, ou administrateur supprimé depuis (populate → null).
  assert.equal(serializePfePackRegistration(storedRegistration, { detail: true }).statusUpdatedBy, null);
  assert.equal(serializePfePackRegistration({ ...storedRegistration, statusUpdatedBy: null }, { detail: true }).statusUpdatedBy, null);
  const { subject, ...withoutSubject } = storedRegistration;
  assert.equal(serializePfePackRegistration(withoutSubject, { detail: true }).subject, "");
});

// Exécute un handler Express (asyncHandler) et attend sa réponse ou son erreur.
function run(handler, req) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ statusCode: this.statusCode, body }); },
    };
    handler(req, res, (error) => resolve({ error }));
  });
}

// Remplace temporairement une méthode du modèle (aucune base de données).
function stubModel(method, implementation) {
  const original = PfePackRegistration[method];
  PfePackRegistration[method] = implementation;
  return () => { PfePackRegistration[method] = original; };
}
const query = (result) => ({ populate: () => query(result), select: () => query(result), lean: async () => result });

test("PATCH /:id/status rejects a bad id or an unknown status before touching the database", async () => {
  let calls = 0;
  const restore = stubModel("findByIdAndUpdate", () => { calls += 1; return query(null); });
  try {
    const badId = await run(updatePfePackRegistrationStatus, { params: { id: "123" }, body: { status: "new" }, user: { _id: adminId } });
    assert.equal(badId.error.statusCode, 400);
    assert.equal(badId.error.message, "Identifiant de demande invalide.");
    for (const status of [undefined, "", "archived", "callback", ["new"], { $ne: "new" }, 1]) {
      const result = await run(updatePfePackRegistrationStatus, { params: { id: registrationId.toString() }, body: { status }, user: { _id: adminId } });
      assert.equal(result.error.statusCode, 400, JSON.stringify(status));
      assert.equal(result.error.message, "Statut invalide.");
    }
    const noBody = await run(updatePfePackRegistrationStatus, { params: { id: registrationId.toString() }, user: { _id: adminId } });
    assert.equal(noBody.error.message, "Statut invalide.");
    assert.equal(calls, 0);
  } finally {
    restore();
  }
});

test("PATCH /:id/status returns 404 for a missing request", async () => {
  const restore = stubModel("findByIdAndUpdate", () => query(null));
  try {
    const result = await run(updatePfePackRegistrationStatus, { params: { id: registrationId.toString() }, body: { status: "confirmed" }, user: { _id: adminId } });
    assert.equal(result.error.statusCode, 404);
  } finally {
    restore();
  }
});

test("PATCH /:id/status records who changed the status and when", async () => {
  let received;
  const restore = stubModel("findByIdAndUpdate", (id, update, options) => {
    received = { id, update, options };
    return query({ ...storedRegistration, ...update.$set, statusUpdatedBy: { _id: adminId, name: "Admin TBF" } });
  });
  try {
    const before = Date.now();
    const result = await run(updatePfePackRegistrationStatus, { params: { id: registrationId.toString() }, body: { status: "confirmed" }, user: { _id: adminId } });
    assert.equal(result.error, undefined);
    assert.equal(received.id, registrationId.toString());
    assert.deepEqual(received.options, { returnDocument: "after", runValidators: true });
    assert.deepEqual(Object.keys(received.update), ["$set", "$unset"]);
    assert.equal(received.update.$set.status, "confirmed");
    assert.deepEqual(received.update.$unset, {
      callbackAt: 1,
      callbackNote: 1,
      callbackScheduledBy: 1,
      callbackSentAt: 1,
      callbackNextAttemptAt: 1,
      callbackAttempts: 1,
      callbackClaimedAt: 1,
    });
    assert.equal(received.update.$set.statusUpdatedBy, adminId);
    assert.ok(received.update.$set.statusUpdatedAt instanceof Date);
    assert.ok(received.update.$set.statusUpdatedAt.getTime() >= before);
    assert.equal(result.body.registration.status, "confirmed");
    assert.deepEqual(result.body.registration.statusUpdatedBy, { _id: adminId, name: "Admin TBF" });
    assert.equal(result.body.registration.subject, "Application de gestion");
  } finally {
    restore();
  }
});

test("PATCH /:id/status stores an optional, trimmed contact note", async () => {
  let received;
  const restore = stubModel("findByIdAndUpdate", (id, update, options) => {
    received = { id, update, options };
    return query({
      ...storedRegistration,
      ...update.$set,
      statusUpdatedBy: { _id: adminId, name: "Admin TBF" },
    });
  });
  try {
    const result = await run(updatePfePackRegistrationStatus, {
      params: { id: registrationId.toString() },
      body: { status: "contacted", contactNote: "  Discussion sur le calendrier du projet.  " },
      user: { _id: adminId },
    });
    assert.equal(result.error, undefined);
    assert.equal(received.update.$set.status, "contacted");
    assert.equal(received.update.$set.contactNote, "Discussion sur le calendrier du projet.");
    assert.equal(result.body.registration.contactNote, "Discussion sur le calendrier du projet.");

    await run(updatePfePackRegistrationStatus, {
      params: { id: registrationId.toString() },
      body: { status: "contacted" },
      user: { _id: adminId },
    });
    assert.equal(received.update.$set.contactNote, "");
  } finally {
    restore();
  }
});

test("PATCH /:id/status rejects invalid contact notes before updating", async () => {
  let calls = 0;
  const restore = stubModel("findByIdAndUpdate", () => { calls += 1; return query(null); });
  try {
    for (const contactNote of [null, 1, [], "x".repeat(501)]) {
      const result = await run(updatePfePackRegistrationStatus, {
        params: { id: registrationId.toString() },
        body: { status: "contacted", contactNote },
        user: { _id: adminId },
      });
      assert.equal(result.error.statusCode, 400);
    }
    assert.equal(calls, 0);
  } finally {
    restore();
  }
});

test("PATCH /:id/callback requires a near-term time and a non-empty note", async () => {
  let calls = 0;
  const restore = stubModel("findByIdAndUpdate", () => { calls += 1; return query(null); });
  try {
    const invalidId = await run(schedulePfePackCallback, {
      params: { id: "bad" }, body: { callbackAt: futureAppointment(), note: "Rappeler" }, user: { _id: adminId },
    });
    assert.equal(invalidId.error.statusCode, 400);
    for (const body of [
      { callbackAt: "not-a-date", note: "Rappeler" },
      { callbackAt: new Date(Date.now() - 60_000).toISOString(), note: "Rappeler" },
      { callbackAt: new Date(Date.now() + 49 * 60 * 60_000).toISOString(), note: "Rappeler" },
      { callbackAt: futureAppointment(), note: " " },
      { callbackAt: futureAppointment(), note: "x".repeat(501) },
    ]) {
      const result = await run(schedulePfePackCallback, {
        params: { id: registrationId.toString() }, body, user: { _id: adminId },
      });
      assert.equal(result.error.statusCode, 400);
    }
    assert.equal(calls, 0);
  } finally {
    restore();
  }
});

test("PATCH /:id/callback records the admin, time and required note", async () => {
  let received;
  const callbackAt = new Date(Date.now() + 47 * 60 * 60_000);
  const restore = stubModel("findByIdAndUpdate", (id, update, options) => {
    received = { id, update, options };
    return query({
      ...storedRegistration,
      ...update.$set,
      statusUpdatedBy: { _id: adminId, name: "Admin TBF" },
      callbackScheduledBy: { _id: adminId, name: "Admin TBF" },
    });
  });
  try {
    const result = await run(schedulePfePackCallback, {
      params: { id: registrationId.toString() },
      body: { callbackAt: callbackAt.toISOString(), note: "  Réessayer après le cours  " },
      user: { _id: adminId },
    });
    assert.equal(result.error, undefined);
    assert.equal(received.id, registrationId.toString());
    assert.deepEqual(received.options, { returnDocument: "after", runValidators: true });
    assert.equal(received.update.$set.status, "callback");
    assert.equal(received.update.$set.statusUpdatedBy, adminId);
    assert.equal(received.update.$set.callbackScheduledBy, adminId);
    assert.equal(received.update.$set.callbackAt.toISOString(), callbackAt.toISOString());
    assert.equal(received.update.$set.callbackNote, "Réessayer après le cours");
    assert.equal(received.update.$set.callbackSentAt, null);
    assert.equal(result.body.registration.status, "callback");
    assert.equal(result.body.registration.callbackNote, "Réessayer après le cours");
    assert.equal(result.body.registration.callbackAt.toISOString(), callbackAt.toISOString());
    assert.deepEqual(result.body.registration.callbackScheduledBy, { _id: adminId, name: "Admin TBF" });
  } finally {
    restore();
  }
});

test("GET /:id rejects a bad id and serialises an old request as new", async () => {
  const restore = stubModel("findById", () => query(storedRegistration));
  try {
    const badId = await run(getPfePackRegistrationById, { params: { id: "not-an-id" } });
    assert.equal(badId.error.statusCode, 400);
    const result = await run(getPfePackRegistrationById, { params: { id: registrationId.toString() } });
    assert.equal(result.body.status, "new");
    assert.equal(result.body.statusUpdatedBy, null);
    assert.equal(result.body.consentConfirmed, true);
  } finally {
    restore();
  }
});

/* ── Programme : Pack PFE ou Summer Camp (même formulaire, même collection) ── */
test("the program is optional and defaults to the PFE Pack", () => {
  assert.equal(validatePfePackRegistration(validInput).program, "pfe-pack");
  for (const program of [undefined, "", "   "]) {
    assert.equal(validatePfePackRegistration({ ...validInput, program }).program, "pfe-pack", JSON.stringify(program));
  }
  assert.equal(validatePfePackRegistration({ ...validInput, program: "pfe-pack" }).program, "pfe-pack");
  assert.equal(validatePfePackRegistration({ ...validInput, program: "summer-camp" }).program, "summer-camp");
  assert.equal(validatePfePackRegistration({ ...validInput, program: " summer-camp " }).program, "summer-camp");
});

test("an unknown program or a non-string value is rejected", () => {
  for (const program of ["summer", "Summer-Camp", "all", null, 1, true, ["summer-camp"], { $ne: "pfe-pack" }]) {
    assert.throws(
      () => validatePfePackRegistration({ ...validInput, program }),
      { statusCode: 400, message: "Programme invalide." },
      JSON.stringify(program),
    );
  }
});

test("a Summer Camp request keeps every other rule and still cannot set its status", () => {
  const result = validatePfePackRegistration({ ...validInput, program: "summer-camp", status: "confirmed", statusUpdatedBy: adminId.toString() });
  assert.equal(result.program, "summer-camp");
  assert.equal("status" in result, false);
  assert.equal("statusUpdatedBy" in result, false);
  assert.doesNotThrow(() => validatePfePackRegistration({ ...minimalInput, program: "summer-camp", technologies: [] }));
});

test("the model stores the program and only accepts the two programs", async () => {
  const { program, ...withoutProgram } = validatePfePackRegistration(validInput);
  assert.equal(program, "pfe-pack");
  assert.equal(new PfePackRegistration(withoutProgram).program, "pfe-pack");
  await new PfePackRegistration({ ...withoutProgram, program: "summer-camp" }).validate();
  await assert.rejects(new PfePackRegistration({ ...withoutProgram, program: "bootcamp" }).validate(), { name: "ValidationError" });
  assert.ok(PfePackRegistration.schema.indexes().some(([fields]) => fields.program === 1 && fields.createdAt === -1));
});

test("requests saved before the program existed are serialised as PFE Pack", () => {
  assert.equal(serializePfePackRegistration(storedRegistration).program, "pfe-pack");
  assert.equal(serializePfePackRegistration({ ...storedRegistration, program: "unknown" }).program, "pfe-pack");
  assert.equal(serializePfePackRegistration({ ...storedRegistration, program: null }).program, "pfe-pack");
  assert.equal(serializePfePackRegistration({ ...storedRegistration, program: "summer-camp" }).program, "summer-camp");
  assert.equal(serializePfePackRegistration({ ...storedRegistration, program: "summer-camp" }, { detail: true }).program, "summer-camp");
  assert.equal(serializePfePackRegistration(storedRegistration, { detail: true }).program, "pfe-pack");
});

test("POST / stores the program and answers with a message for that program", async () => {
  const created = [];
  const restore = stubModel("create", async (data) => { created.push(data); return { _id: registrationId, ...data }; });
  try {
    const pack = await run(createPfePackRegistration, { body: { ...validInput } });
    assert.equal(pack.statusCode, 201);
    assert.equal(pack.body.message, "Votre demande pour le Pack PFE a bien été envoyée.");
    assert.deepEqual(pack.body.registration, { id: registrationId });

    const camp = await run(createPfePackRegistration, { body: { ...validInput, program: "summer-camp", status: "confirmed" } });
    assert.equal(camp.statusCode, 201);
    assert.equal(camp.body.message, "Votre demande pour le Summer Camp a bien été envoyée.");

    assert.deepEqual(created.map((data) => data.program), ["pfe-pack", "summer-camp"]);
    assert.equal("status" in created[1], false);

    const newRequest = await run(createPfePackRegistration, {
      body: { ...minimalInput, appointmentAt: futureAppointment(), appointmentTimeZone: "Africa/Tunis" },
    });
    assert.equal(newRequest.statusCode, 201);
    assert.equal(created[2].fullName, "Amel Ben Salah");
    assert.ok(created[2].appointmentAt instanceof Date);
    assert.equal(created[2].appointmentTimeZone, "Africa/Tunis");
  } finally {
    restore();
  }
});

test("POST / rejects an invalid program before touching the database", async () => {
  let calls = 0;
  const restore = stubModel("create", async () => { calls += 1; return { _id: registrationId }; });
  try {
    const result = await run(createPfePackRegistration, { body: { ...validInput, program: "bootcamp" } });
    assert.equal(result.error.statusCode, 400);
    assert.equal(result.error.message, "Programme invalide.");
    assert.equal(calls, 0);
  } finally {
    restore();
  }
});

test("GET / returns a JSON array of every program, each with its program", async () => {
  let selected = "";
  const restore = stubModel("find", () => ({
    sort: () => ({
      select: (fields) => {
        selected = fields;
        return { lean: async () => [{ ...storedRegistration, program: "summer-camp" }, storedRegistration] };
      },
    }),
  }));
  try {
    const result = await run(getPfePackRegistrations, {});
    assert.ok(Array.isArray(result.body));
    assert.deepEqual(result.body.map((item) => item.program), ["summer-camp", "pfe-pack"]);
    assert.ok(selected.split(" ").includes("program"));
    assert.equal("subject" in result.body[0], false);
  } finally {
    restore();
  }
});


test("POST /import marks PDF contacts and skips existing and repeated email or phone", async () => {
  let inserted;
  const restoreFind = stubModel("find", () => ({
    select: () => ({
      lean: async () => [
        { email: "already@example.com", phone: "+216 20 000 000" },
      ],
    }),
  }));
  const restoreInsertMany = stubModel("insertMany", async (contacts) => {
    inserted = contacts;
    return contacts.map((contact, index) => ({
      ...contact,
      _id: new mongoose.Types.ObjectId(),
      createdAt: new Date(`2026-12-0${index + 1}T10:00:00Z`),
    }));
  });

  try {
    const result = await run(importPfePackRegistrations, {
      body: {
        contacts: [
          { fullName: "Existing", email: "ALREADY@example.com", phone: "" },
          { fullName: "", email: "new@example.com", phone: "50 111 222" },
          { fullName: "Duplicate phone", email: "", phone: "20000000" },
          { fullName: "Repeated email", email: "NEW@example.com", phone: "" },
          { fullName: "Name only", email: "", phone: "", university: "ESPRIT" },
        ],
      },
    });

    assert.equal(result.error, undefined);
    assert.equal(result.statusCode, 201);
    assert.equal(result.body.importedCount, 2);
    assert.equal(result.body.duplicateCount, 3);
    assert.equal(inserted.length, 2);
    assert.equal(inserted[0].source, "pdf-import");
    assert.equal(inserted[0].program, "pfe-pack");
    assert.equal(inserted[0].consentConfirmed, false);
    assert.equal(result.body.registrations[0].source, "pdf-import");
    assert.equal(result.body.registrations[0].status, "new");
  } finally {
    restoreFind();
    restoreInsertMany();
  }
});

test("POST /import handles mixed programs and deduplicates within each program", async () => {
  let inserted;
  const restoreFind = stubModel("find", () => ({
    select: () => ({
      lean: async () => [{ email: "student@example.com", phone: "20123456", program: "pfe-pack" }],
    }),
  }));
  const restoreInsertMany = stubModel("insertMany", async (contacts) => {
    inserted = contacts;
    return contacts.map((contact) => ({ ...contact, _id: new mongoose.Types.ObjectId(), createdAt: new Date() }));
  });
  try {
    const result = await run(importPfePackRegistrations, {
      body: {
        contacts: [
          { fullName: "Student Name", email: "student@example.com", phone: "20123456", university: "Sesame", program: "summer-camp" },
          { fullName: "Existing PFE", email: "student@example.com", phone: "20123456", program: "pfe-pack" },
          { fullName: "Duplicate Summer Camp", email: "student@example.com", phone: "20123456", program: "summer-camp" },
        ],
      },
    });
    assert.equal(result.error, undefined);
    assert.equal(result.body.importedCount, 1);
    assert.equal(result.body.duplicateCount, 2);
    assert.equal(inserted[0].program, "summer-camp");
  } finally {
    restoreFind();
    restoreInsertMany();
  }
});

test("POST /manual creates a PFE Pack entry and rejects duplicate contact details", async () => {
  let inserted;
  const restoreFind = stubModel("find", () => ({
    select: () => ({ lean: async () => [] }),
  }));
  const restoreCreate = stubModel("create", async (contacts) => {
    inserted = contacts;
    return contacts.map((contact) => ({
      ...contact,
      _id: new mongoose.Types.ObjectId(),
      createdAt: new Date("2026-12-11T10:00:00Z"),
    }));
  });
  try {
    const result = await run(createAdminPfePackRegistration, {
      body: {
        firstName: "Hana",
        lastName: "Bouyacha",
        email: "HANA@SESAME.COM.TN",
        phone: "+216 20 123 456",
        university: "Sesame University",
      },
    });
    assert.equal(result.error, undefined);
    assert.equal(result.statusCode, 201);
    assert.equal(inserted[0].source, "admin-entry");
    assert.equal(inserted[0].program, "pfe-pack");
    assert.equal(inserted[0].email, "hana@sesame.com.tn");
    assert.equal(inserted[0].consentConfirmed, false);
    assert.equal(result.body.registration.source, "admin-entry");
  } finally {
    restoreFind();
    restoreCreate();
  }

  const restoreDuplicateFind = stubModel("find", () => ({
    select: () => ({ lean: async () => [{ email: "hana@sesame.com.tn", phone: "" }] }),
  }));
  try {
    const duplicate = await run(createAdminPfePackRegistration, {
      body: {
        firstName: "Hana",
        lastName: "Bouyacha",
        email: "hana@sesame.com.tn",
        phone: "+216 20 123 456",
        university: "Sesame University",
      },
    });
    assert.equal(duplicate.error.statusCode, 409);
  } finally {
    restoreDuplicateFind();
  }

  let summerCampInserted;
  const restoreSummerCampFind = stubModel("find", () => ({
    select: () => ({ lean: async () => [{ email: "hana@sesame.com.tn", phone: "+216 20 123 456", program: "pfe-pack" }] }),
  }));
  const restoreSummerCampCreate = stubModel("create", async (contacts) => {
    summerCampInserted = contacts;
    return contacts.map((contact) => ({ ...contact, _id: new mongoose.Types.ObjectId(), createdAt: new Date() }));
  });
  try {
    const result = await run(createAdminPfePackRegistration, {
      body: {
        firstName: "Hana",
        lastName: "Bouyacha",
        email: "hana@sesame.com.tn",
        phone: "+216 20 123 456",
        university: "Sesame University",
        program: "summer-camp",
      },
    });
    assert.equal(result.error, undefined);
    assert.equal(result.body.registration.program, "summer-camp");
    assert.equal(summerCampInserted[0].program, "summer-camp");
  } finally {
    restoreSummerCampFind();
    restoreSummerCampCreate();
  }
});

test("POST /manual accepts blank optional student fields", async () => {
  let inserted;
  const restoreFind = stubModel("find", () => ({
    select: () => ({ lean: async () => [] }),
  }));
  const restoreCreate = stubModel("create", async (contacts) => {
    inserted = contacts;
    return contacts.map((contact) => ({ ...contact, _id: new mongoose.Types.ObjectId() }));
  });
  try {
    const result = await run(createAdminPfePackRegistration, { body: {} });
    assert.equal(result.error, undefined);
    assert.equal(result.statusCode, 201);
    assert.equal(inserted[0].fullName, "");
    assert.equal(inserted[0].email, "");
    assert.equal(inserted[0].phone, "");
    assert.equal(inserted[0].university, "");
  } finally {
    restoreFind();
    restoreCreate();
  }
});

test("PATCH /:id/contact updates PDF and manual entries without changing tracking or consent", async () => {
  for (const source of ["pdf-import", "admin-entry"]) {
    let update;
    const restoreCurrent = stubModel("findById", () => query({ source, program: "summer-camp" }));
    const restoreFind = stubModel("find", () => ({
      select: () => ({
        lean: async () => [{
          _id: registrationId,
          email: "old@example.com",
          phone: "20111111",
          program: "summer-camp",
        }],
      }),
    }));
    const restoreUpdate = stubModel("findByIdAndUpdate", (id, changes, options) => {
      update = { id, changes, options };
      return query({
        ...storedRegistration,
        ...changes.$set,
        source,
        status: "contacted",
        consentConfirmed: false,
      });
    });
    try {
      const result = await run(updateAdminPfePackRegistration, {
        params: { id: registrationId.toString() },
        body: {
          fullName: "",
          email: "",
          phone: "",
          university: "",
          city: "",
          program: "summer-camp",
        },
      });
      assert.equal(result.error, undefined);
      assert.equal(result.body.registration.source, source);
      assert.equal(result.body.registration.fullName, "");
      assert.equal(result.body.registration.email, "");
      assert.equal(result.body.registration.program, "summer-camp");
      assert.equal(result.body.registration.status, "contacted");
      assert.equal(update.changes.$set.university, "");
      assert.equal(update.changes.$set.firstName, "");
      assert.equal(update.changes.$set.lastName, "");
      assert.equal("status" in update.changes.$set, false);
      assert.equal("consentConfirmed" in update.changes.$set, false);
      assert.deepEqual(update.options, { returnDocument: "after", runValidators: true });
    } finally {
      restoreCurrent();
      restoreFind();
      restoreUpdate();
    }
  }
});

test("PATCH /:id/contact rejects public-form records and duplicate details", async () => {
  let duplicateChecks = 0;
  let source = "form";
  const restoreCurrent = stubModel("findById", () => query({ source, program: "pfe-pack" }));
  const restoreFind = stubModel("find", () => {
    duplicateChecks += 1;
    return { select: () => ({ lean: async () => [{ _id: new mongoose.Types.ObjectId(), email: "new@example.com", phone: "", program: "pfe-pack" }] }) };
  });
  const restoreUpdate = stubModel("findByIdAndUpdate", () => { throw new Error("Should not update"); });
  try {
    const formRecord = await run(updateAdminPfePackRegistration, {
      params: { id: registrationId.toString() },
      body: { fullName: "Student", email: "new@example.com", phone: "20123456", university: "University" },
    });
    assert.equal(formRecord.error.statusCode, 403);
    assert.equal(duplicateChecks, 0);

    source = "pdf-import";
    const duplicate = await run(updateAdminPfePackRegistration, {
      params: { id: registrationId.toString() },
      body: { fullName: "Student", email: "new@example.com", phone: "20123456", university: "University" },
    });
    assert.equal(duplicate.error.statusCode, 409);
    assert.equal(duplicateChecks, 1);
  } finally {
    restoreCurrent();
    restoreFind();
    restoreUpdate();
  }
});
