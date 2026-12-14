import test from "node:test";
import assert from "node:assert/strict";
import HackathonParticipant from "../models/hackathonParticipant.model.js";
import {
  createHackathonParticipant,
  getHackathonParticipants,
  submitHackathonParticipant,
} from "../controllers/hackathonParticipant.controller.js";

function run(handler, req = {}) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ statusCode: this.statusCode, body }); },
    };
    handler(req, res, (error) => resolve({ error }));
  });
}

function stubModel(method, implementation) {
  const original = HackathonParticipant[method];
  HackathonParticipant[method] = implementation;
  return () => { HackathonParticipant[method] = original; };
}

test("public hackathon registration requires contact details and does not return personal data", async () => {
  let inserted;
  const restore = stubModel("create", async (participant) => { inserted = participant; return participant; });
  try {
    const result = await run(submitHackathonParticipant, {
      body: {
        fullName: "  Hana Ben Ali ",
        phone: " 20 123 456 ",
        email: "HANA@example.com",
        university: "",
        eventName: "Hackathon Tunis",
      },
    });
    assert.equal(result.error, undefined);
    assert.equal(result.statusCode, 201);
    assert.deepEqual(result.body, { message: "Votre formulaire a bien été envoyé." });
    assert.deepEqual(inserted, {
      fullName: "Hana Ben Ali",
      phone: "20 123 456",
      email: "hana@example.com",
      educationLevel: "",
      university: "",
      eventName: "Hackathon Tunis",
      prizeDescription: "",
      prizeAmount: "",
      source: "form",
    });
  } finally {
    restore();
  }
});

test("public hackathon registration rejects missing or invalid required contact fields before saving", async () => {
  let calls = 0;
  const restore = stubModel("create", async () => { calls += 1; });
  try {
    for (const body of [
      { fullName: "", phone: "20123456", email: "student@example.com" },
      { fullName: "Student", phone: "", email: "student@example.com" },
      { fullName: "Student", phone: "20123456", email: "bad-email" },
      { fullName: "Student", phone: "123", email: "student@example.com" },
    ]) {
      const result = await run(submitHackathonParticipant, { body });
      assert.equal(result.error.statusCode, 400);
    }
    assert.equal(calls, 0);
  } finally {
    restore();
  }
});

test("admin hackathon entries accept all fields blank and validate non-empty optional contact values", async () => {
  let inserted;
  const restore = stubModel("create", async (records) => {
    inserted = records[0];
    return [inserted];
  });
  try {
    const result = await run(createHackathonParticipant, { body: {} });
    assert.equal(result.error, undefined);
    assert.equal(result.statusCode, 201);
    assert.equal(inserted.source, "admin-entry");
    assert.equal(inserted.fullName, "");
    assert.equal(inserted.phone, "");
    assert.equal(inserted.email, "");

    const invalid = await run(createHackathonParticipant, { body: { email: "invalid" } });
    assert.equal(invalid.error.statusCode, 400);
  } finally {
    restore();
  }
});

test("admin can retrieve the participant list", async () => {
  const records = [{ _id: "participant-id", fullName: "Student" }];
  const restore = stubModel("find", () => ({
    sort: () => ({ lean: async () => records }),
  }));
  try {
    const result = await run(getHackathonParticipants);
    assert.deepEqual(result.body, records);
  } finally {
    restore();
  }
});
