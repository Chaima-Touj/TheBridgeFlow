import assert from "node:assert/strict";
import test from "node:test";
import WhatsAppMessage from "./whatsappMessage.model.js";

test("enforces one WhatsApp message per news article and student", () => {
  const index = WhatsAppMessage.schema.indexes().find(([keys]) =>
    keys.news === 1 && keys.student === 1);
  assert.ok(index);
  assert.equal(index[1].unique, true);
});

test("keeps wamid unique only after Meta assigns a string ID", () => {
  const index = WhatsAppMessage.schema.indexes().find(([keys]) => keys.wamid === 1);
  assert.ok(index);
  assert.equal(index[1].unique, true);
  assert.deepEqual(index[1].partialFilterExpression, { wamid: { $type: "string" } });
});
