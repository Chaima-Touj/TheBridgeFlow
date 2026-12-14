import test from "node:test";
import assert from "node:assert/strict";
import { isPfeStaffRequestAllowed } from "../middleware/auth.middleware.js";

test("PFE staff can only read PFE records, update their status and use basic session endpoints", () => {
  const allowed = [
    { baseUrl: "/api/auth", path: "/me", method: "GET" },
    { baseUrl: "/api/auth", path: "/logout", method: "POST" },
    { baseUrl: "/api/pfe-pack/registrations", path: "/", method: "GET" },
    { baseUrl: "/api/pfe-pack/registrations", path: "/507f1f77bcf86cd799439011", method: "GET" },
    { baseUrl: "/api/pfe-pack/registrations", path: "/507f1f77bcf86cd799439011/status", method: "PATCH" },
  ];
  for (const request of allowed) assert.equal(isPfeStaffRequestAllowed(request), true, JSON.stringify(request));
});

test("PFE staff cannot use account-management, import, editing, callbacks or unrelated APIs", () => {
  const denied = [
    { baseUrl: "/api/auth", path: "/password", method: "PUT" },
    { baseUrl: "/api/auth", path: "/profile", method: "PUT" },
    { baseUrl: "/api/pfe-pack/registrations", path: "/import", method: "POST" },
    { baseUrl: "/api/pfe-pack/registrations", path: "/manual", method: "POST" },
    { baseUrl: "/api/pfe-pack/registrations", path: "/507f1f77bcf86cd799439011/contact", method: "PATCH" },
    { baseUrl: "/api/pfe-pack/registrations", path: "/507f1f77bcf86cd799439011/callback", method: "PATCH" },
    { baseUrl: "/api/notifications", path: "/", method: "GET" },
    { baseUrl: "/api/admin", path: "/pfe-staff", method: "POST" },
  ];
  for (const request of denied) assert.equal(isPfeStaffRequestAllowed(request), false, JSON.stringify(request));
});
