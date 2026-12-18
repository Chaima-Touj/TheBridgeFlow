import test from "node:test";
import assert from "node:assert/strict";
import { getEventRegistrationPath, isOpenDoorEvent } from "./eventRegistrationLink.js";

test("recognizes Open Door events from their title or category", () => {
  assert.equal(isOpenDoorEvent({ title: "Open Door - Tunis & Sousse" }), true);
  assert.equal(isOpenDoorEvent({ title: "Journée portes ouvertes" }), true);
  assert.equal(isOpenDoorEvent({ title: "Free workshop", category: "Open Door" }), true);
  assert.equal(isOpenDoorEvent({ title: "Open source workshop" }), false);
});

test("uses the Open Door vanity path and keeps event IDs for other events", () => {
  assert.equal(getEventRegistrationPath({ title: "Open Door", _id: "open-door-id" }), "/opendoor");
  assert.equal(getEventRegistrationPath({ title: "React workshop", _id: "react-id" }), "/formulaire-event/react-id");
});
