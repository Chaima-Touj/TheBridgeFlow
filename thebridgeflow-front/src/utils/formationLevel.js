const LEVEL_KEYS = {
  "Débutant": "profileEditor.levelDebutant",
  "Débutant à Intermédiaire": "formationDetail.levelBeginnerIntermediate",
  "Intermédiaire": "profileEditor.levelIntermediaire",
  "Intermédiaire à Avancé": "formationDetail.levelIntermediateAdvanced",
};

export function formationLevelLabel(level, t) {
  const key = LEVEL_KEYS[level];
  return key ? t(key) : level;
}
