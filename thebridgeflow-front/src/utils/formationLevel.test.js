import test from "node:test";
import assert from "node:assert/strict";
import { formationLevelLabel } from "./formationLevel.js";

test("known formation levels are translated without changing unknown values", () => {
  const t = (key) => `translated:${key}`;
  assert.equal(formationLevelLabel("Débutant", t), "translated:profileEditor.levelDebutant");
  assert.equal(
    formationLevelLabel("Débutant à Intermédiaire", t),
    "translated:formationDetail.levelBeginnerIntermediate",
  );
  assert.equal(formationLevelLabel("Intermédiaire", t), "translated:profileEditor.levelIntermediaire");
  assert.equal(
    formationLevelLabel("Intermédiaire à Avancé", t),
    "translated:formationDetail.levelIntermediateAdvanced",
  );
  assert.equal(formationLevelLabel("Formation spécialisée", t), "Formation spécialisée");
  assert.equal(formationLevelLabel(undefined, t), undefined);
});
