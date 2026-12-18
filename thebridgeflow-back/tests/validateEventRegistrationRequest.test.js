import test from "node:test";
import assert from "node:assert/strict";
import { validateEventRegistrationRequest } from "../utils/validateEventRegistrationRequest.js";

test("validates and normalizes a public event registration", () => {
  assert.deepEqual(validateEventRegistrationRequest({
    fullName: "  Sarra   Ben Ali ",
    email: "Sarra.BenAli@Example.com",
    phone: "+216 20 123 456",
    eventCity: "Sousse",
    university: "  Université de Sousse ",
    ignored: "discarded",
  }), {
    fullName: "Sarra Ben Ali",
    firstName: "Sarra",
    lastName: "Ben Ali",
    email: "sarra.benali@example.com",
    phone: "+216 20 123 456",
    eventCity: "Sousse",
    university: "Université de Sousse",
  });

  assert.equal(validateEventRegistrationRequest({
    fullName: "Sarra Ben Ali",
    email: "sarra@example.com",
    phone: "20123456",
    eventCity: "Tunis",
    university: "",
  }).university, "");
});

test("requires valid contact details and a supported event city", () => {
  const valid = { fullName: "Sarra Ben Ali", email: "sarra@example.com", phone: "20123456", eventCity: "Tunis" };
  for (const input of [
    { ...valid, fullName: " " },
    { ...valid, email: "bad-address" },
    { ...valid, phone: "123" },
    { ...valid, eventCity: "Monastir" },
    { ...valid, university: { $ne: "" } },
  ]) {
    assert.throws(() => validateEventRegistrationRequest(input), { statusCode: 400 });
  }
});
