/* Traduction des messages renvoyés par l'API.
   Le backend répond en français ({ message: "Offre non trouvée" }). En anglais
   et en arabe, l'intercepteur axios de services/api.js remplace ces textes par
   leur traduction (clés i18n apiMessages.*) ; le texte d'origine reste dans
   messageFr (errorFr, msgFr…) pour le code qui le compare.
   - Correspondance exacte : table générée (apiMessages.table.js), chargée à la
     demande, jamais en français.
   - Messages dynamiques : gabarits « Le champ « {{label}} » est obligatoire. »
     reconnus par une correspondance ancrée en temps linéaire (startsWith,
     indexOf, endsWith : aucune expression régulière à retour arrière).
   - Texte inconnu : inchangé. Réponses non-objet (Blob, ArrayBuffer, flux,
     tableaux, texte) : jamais modifiées. */

// Champs de message lus par le front (et errors[].msg / errors[].message).
const MESSAGE_FIELDS = ["message", "error"];
const ERROR_ITEM_FIELDS = ["msg", "message"];
// Au-delà, ce n'est pas un message d'erreur de l'API : aucune recherche.
const MAX_MESSAGE_LENGTH = 2000;
// Morceaux réservés aux paramètres (libellés de champs, « 3 candidature(s) »…).
const FRAGMENT_PREFIX = "fragments.";
const LIST_SEPARATORS = {
  en: { comma: ", ", and: " and ", semicolon: "; " },
  ar: { comma: "، ", and: " و", semicolon: "؛ " },
};

export const normalizeApiLanguage = (language) => String(language || "").slice(0, 2).toLowerCase();

export function isPlainObject(value) {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/* « Rôle invalide. Attendu : {{roles}}. » → { literals: ["Rôle invalide. Attendu : ", "."], names: ["roles"] } */
export function compileTemplate(french) {
  const literals = [];
  const names = [];
  const pattern = /\{\{(\w+)\}\}/g;
  let last = 0;
  for (let match = pattern.exec(french); match; match = pattern.exec(french)) {
    literals.push(french.slice(last, match.index));
    names.push(match[1]);
    last = pattern.lastIndex;
  }
  literals.push(french.slice(last));
  return { literals, names };
}

/* Correspondance ancrée au début et à la fin ; chaque paramètre est non vide
   et s'arrête au premier texte fixe suivant. Coût linéaire en la longueur. */
export function matchTemplate({ literals, names }, text) {
  if (typeof text !== "string" || !names.length) return null;
  const first = literals[0];
  const last = literals[literals.length - 1];
  if (text.length < first.length + last.length + names.length) return null;
  if (!text.startsWith(first) || !text.endsWith(last)) return null;
  const end = text.length - last.length;
  const params = {};
  let position = first.length;
  for (let i = 0; i < names.length; i += 1) {
    let valueEnd = end;
    if (i < names.length - 1) {
      const next = literals[i + 1];
      if (!next) return null; // deux paramètres collés : ambigu
      valueEnd = text.indexOf(next, position + 1);
      if (valueEnd === -1 || valueEnd + next.length > end) return null;
    }
    if (valueEnd <= position) return null;
    params[names[i]] = text.slice(position, valueEnd);
    position = valueEnd + (i < names.length - 1 ? literals[i + 1].length : 0);
  }
  return params;
}

export function createApiMessageTranslator(table) {
  const exact = new Map(Object.entries(table?.exact || {}));
  // Gabarits les plus précis (texte fixe le plus long) d'abord.
  const templates = (table?.templates || [])
    .map(([key, french]) => ({ key, ...compileTemplate(french) }))
    .filter((template) => template.names.length)
    .sort((a, b) => b.literals.join("").length - a.literals.join("").length);

  function lookup(text, allowFragments) {
    const key = exact.get(text);
    if (key && (allowFragments || !key.startsWith(FRAGMENT_PREFIX))) return { key, params: {} };
    for (const template of templates) {
      if (!allowFragments && template.key.startsWith(FRAGMENT_PREFIX)) continue;
      const params = matchTemplate(template, text);
      if (params) return { key: template.key, params };
    }
    return null;
  }

  function render(hit, t, language, depth) {
    const params = {};
    for (const [name, value] of Object.entries(hit.params)) {
      params[name] = depth < 2 ? translateParam(value, t, language, depth + 1) : value;
    }
    const fullKey = `apiMessages.${hit.key}`;
    const out = t(fullKey, { ...params, interpolation: { escapeValue: false } });
    return typeof out === "string" && out && out !== fullKey ? out : null;
  }

  function translateOne(text, t, language, depth, allowFragments) {
    const hit = lookup(text, allowFragments);
    return hit ? render(hit, t, language, depth) : null;
  }

  // Paramètre : libellé connu, ou liste « 2 candidature(s), 1 entretien(s) »
  // / « … et … » dont chaque morceau est connu ; sinon valeur d'origine.
  // La liste est essayée d'abord : « 2 étudiant(s) inscrit(s) et 1 demande(s)… »
  // ne doit pas être lu comme un seul morceau « {{n}} demande(s)… ».
  function translateParam(value, t, language, depth) {
    if (value.includes(", ") || value.includes(" et ")) {
      const separators = LIST_SEPARATORS[language] || LIST_SEPARATORS.en;
      const groups = value.split(" et ").map((part) => part.split(", ").map((item) => translateOne(item, t, language, depth, true)));
      if (groups.every((group) => group.every(Boolean))) {
        return groups.map((group) => group.join(separators.comma)).join(separators.and);
      }
    }
    return translateOne(value, t, language, depth, true) || value;
  }

  /* Texte traduit, ou null si le message est inconnu. */
  function translate(text, t, language) {
    if (typeof text !== "string" || !text || text.length > MAX_MESSAGE_LENGTH || typeof t !== "function") return null;
    const direct = translateOne(text, t, language, 0, false);
    if (direct) return direct;
    // Validation Mongoose : plusieurs messages joints par « ; » (error.middleware.js).
    if (text.includes(" ; ")) {
      const parts = text.split(" ; ").map((part) => translateOne(part, t, language, 0, false));
      if (parts.every(Boolean)) return parts.join((LIST_SEPARATORS[language] || LIST_SEPARATORS.en).semicolon);
    }
    return null;
  }

  return { translate, size: exact.size + templates.length };
}

const hasText = (value) => typeof value === "string" && value.length > 0;

/* Vrai si la réponse contient un message à traduire (évite de charger la table). */
export function hasTranslatableText(data) {
  if (!isPlainObject(data)) return false;
  if (MESSAGE_FIELDS.some((field) => hasText(data[field]) && data[`${field}Fr`] === undefined)) return true;
  return Array.isArray(data.errors) && data.errors.some((item) => isPlainObject(item) && ERROR_ITEM_FIELDS.some((field) => hasText(item[field])));
}

function translateFields(source, fields, translateText) {
  let copy = null;
  for (const field of fields) {
    const original = source[field];
    if (!hasText(original) || source[`${field}Fr`] !== undefined) continue;
    const translated = translateText(original);
    if (!translated || translated === original) continue;
    copy = copy || { ...source };
    copy[field] = translated;
    copy[`${field}Fr`] = original;
  }
  return copy || source;
}

/* Copie de data avec les messages traduits (data renvoyé tel quel si rien
   n'est reconnu). Les autres champs restent identiques. */
export function translateApiData(data, translateText) {
  if (!isPlainObject(data)) return data;
  let out = translateFields(data, MESSAGE_FIELDS, translateText);
  if (Array.isArray(data.errors)) {
    const errors = data.errors.map((item) => (isPlainObject(item) ? translateFields(item, ERROR_ITEM_FIELDS, translateText) : item));
    if (errors.some((item, index) => item !== data.errors[index])) out = { ...out, errors };
  }
  return out;
}

/* Intercepteur axios (succès et erreur). getLanguage() → langue affichée,
   getT(lang) → fonction t, loadTable() → import() de la table générée. */
export function createApiMessageInterceptor({ getLanguage, getT, loadTable }) {
  let translatorPromise = null;
  const getTranslator = () => {
    if (!translatorPromise) {
      translatorPromise = Promise.resolve()
        .then(loadTable)
        .then((mod) => createApiMessageTranslator(mod?.default || mod))
        .catch((error) => {
          translatorPromise = null; // nouvel essai à la prochaine réponse
          throw error;
        });
    }
    return translatorPromise;
  };

  async function localize(response) {
    if (!response) return;
    const language = normalizeApiLanguage(getLanguage());
    if (!language || language === "fr" || !hasTranslatableText(response.data)) return;
    try {
      const translator = await getTranslator();
      const t = getT(language);
      response.data = translateApiData(response.data, (text) => translator.translate(text, t, language));
    } catch {
      // Table indisponible (réseau, déploiement en cours) : message français conservé.
    }
  }

  return {
    onFulfilled: async (response) => {
      await localize(response);
      return response;
    },
    onRejected: async (error) => {
      await localize(error?.response);
      return Promise.reject(error);
    },
  };
}
