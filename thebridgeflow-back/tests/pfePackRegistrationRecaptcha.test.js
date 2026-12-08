import test from "node:test";
import assert from "node:assert/strict";
import { verifyRegistrationRecaptcha } from "../routes/pfePackRegistration.routes.js";

const originalSecret = process.env.RECAPTCHA_V2_SECRET_KEY;
const originalFetch = global.fetch;

function createRequest(body) {
  return {
    method: "POST",
    path: "/",
    originalUrl: "/api/pfe-pack/registrations",
    body,
    ip: "127.0.0.1",
    get: () => undefined,
  };
}

function createResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("skipping the appointment bypasses reCAPTCHA only when appointment details are omitted", async () => {
  process.env.RECAPTCHA_V2_SECRET_KEY = "test-secret";
  global.fetch = async () => { throw new Error("must not call Google"); };
  try {
    for (const body of [
      { skipAppointment: true },
      { skipAppointment: true, appointmentAt: undefined, appointmentTimeZone: undefined },
    ]) {
      const response = createResponse();
      let nextCalled = false;
      await verifyRegistrationRecaptcha(createRequest(body), response, () => { nextCalled = true; });
      assert.equal(nextCalled, true);
      assert.equal(response.statusCode, null);
    }
  } finally {
    if (originalSecret === undefined) delete process.env.RECAPTCHA_V2_SECRET_KEY;
    else process.env.RECAPTCHA_V2_SECRET_KEY = originalSecret;
    global.fetch = originalFetch;
  }
});

test("appointment requests and requests without the skip flag still require reCAPTCHA", async () => {
  process.env.RECAPTCHA_V2_SECRET_KEY = "test-secret";
  global.fetch = async () => { throw new Error("must not call Google"); };
  try {
    for (const body of [
      { skipAppointment: false },
      { skipAppointment: true, appointmentAt: "2027-01-01T10:00:00.000Z" },
    ]) {
      const response = createResponse();
      let nextCalled = false;
      await verifyRegistrationRecaptcha(createRequest(body), response, () => { nextCalled = true; });
      assert.equal(response.statusCode, 403);
      assert.equal(nextCalled, false);
    }
  } finally {
    if (originalSecret === undefined) delete process.env.RECAPTCHA_V2_SECRET_KEY;
    else process.env.RECAPTCHA_V2_SECRET_KEY = originalSecret;
    global.fetch = originalFetch;
  }
});
