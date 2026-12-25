import assert from "node:assert/strict";
import test from "node:test";
import NewsEmailDelivery from "./newsEmailDelivery.model.js";

test("enforces one news e-mail per article and address", () => {
  const index = NewsEmailDelivery.schema.indexes().find(([keys]) => keys.news === 1 && keys.email === 1);
  assert.ok(index);
  assert.equal(index[1].unique, true);
});

test("stores addresses in lowercase so the unique index catches case variants", () => {
  const delivery = new NewsEmailDelivery({
    news: "65f1a2b3c4d5e6f708192a3b",
    email: "  Etudiant@Example.TN ",
    recipientType: "student",
  });
  assert.equal(delivery.email, "etudiant@example.tn");
  assert.equal(delivery.status, "pending");
});
