import test from "node:test";
import assert from "node:assert/strict";
import User from "../models/users.model.js";
import {
  createPfePackStaff,
  updatePfePackStaffStatus,
} from "../controllers/pfePackStaff.controller.js";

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
  const original = User[method];
  User[method] = implementation;
  return () => { User[method] = original; };
}

test("admin-created PFE staff gets a verified, active, scoped role and no password in the response", async () => {
  let inserted;
  const restoreExists = stubModel("exists", async () => null);
  const restoreCreate = stubModel("create", async (users) => {
    inserted = users[0];
    return [{ ...inserted, _id: "staff-id", createdAt: new Date("2026-12-01T10:00:00Z") }];
  });
  try {
    const result = await run(createPfePackStaff, {
      body: {
        name: "  Team Member ",
        email: " MEMBER@EXAMPLE.COM ",
        password: "StrongPass1!",
      },
    });
    assert.equal(result.error, undefined);
    assert.equal(result.statusCode, 201);
    assert.deepEqual(inserted, {
      name: "Team Member",
      email: "member@example.com",
      password: "StrongPass1!",
      role: "pfe-staff",
      isVerified: true,
      isActive: true,
    });
    assert.equal(result.body.staff.email, "member@example.com");
    assert.equal("password" in result.body.staff, false);
  } finally {
    restoreExists();
    restoreCreate();
  }
});

test("PFE staff creation rejects weak passwords and duplicate emails without creating accounts", async () => {
  let creates = 0;
  const restoreExists = stubModel("exists", async ({ email }) => (email === "used@example.com" ? { _id: "used" } : null));
  const restoreCreate = stubModel("create", async () => { creates += 1; });
  try {
    for (const password of ["", "lowercase1!", "NoNumber!", "NoSpecial1", "Short1!"]) {
      const result = await run(createPfePackStaff, {
        body: { name: "Staff", email: "staff@example.com", password },
      });
      assert.equal(result.error.statusCode, 400);
    }
    const duplicate = await run(createPfePackStaff, {
      body: { name: "Staff", email: "used@example.com", password: "StrongPass1!" },
    });
    assert.equal(duplicate.error.statusCode, 409);
    assert.equal(creates, 0);
  } finally {
    restoreExists();
    restoreCreate();
  }
});

test("PFE staff status changes target only pfe-staff accounts", async () => {
  let query;
  const restoreUpdate = stubModel("findOneAndUpdate", (...args) => {
    query = args;
    return { select: () => ({ lean: async () => ({ _id: "staff-id", role: "pfe-staff", isActive: false }) }) };
  });
  try {
    const result = await run(updatePfePackStaffStatus, {
      params: { id: "staff-id" },
      body: { isActive: false },
    });
    assert.equal(result.error, undefined);
    assert.deepEqual(query[0], { _id: "staff-id", role: "pfe-staff" });
    assert.deepEqual(query[1], { $set: { isActive: false } });
  } finally {
    restoreUpdate();
  }
});
