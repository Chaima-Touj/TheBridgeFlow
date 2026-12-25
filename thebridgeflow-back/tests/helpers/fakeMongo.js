import mongoose from "mongoose";

/* ── Base MongoDB en mémoire pour les tests (aucune connexion) ──────────────
   Remplace, le temps d'un test (t.mock.method), les méthodes statiques des
   modèles Mongoose utilisées par les services : find / findOne / findById /
   findOneAndUpdate / updateOne / updateMany / create / insertMany /
   countDocuments / distinct / exists / deleteMany / deleteOne. Filtres : égalité (null =
   champ absent), chemins pointés, $eq $ne $gt $gte $lt $lte $in $nin $exists
   $type $not $regex, $or $and $nor. Mises à jour : $set $setOnInsert $unset
   $inc $max $min $push, upsert, returnDocument "before" / "after" (ou new).
   Valeurs par défaut et validation du schéma appliquées à l'insertion,
   timestamps gérés, index uniques (y compris partiels) respectés (E11000). */

const { ObjectId } = mongoose.Types;

function isPlainObject(value) {
  return value !== null
    && typeof value === "object"
    && !(value instanceof Date)
    && !(value instanceof ObjectId)
    && !(value instanceof RegExp)
    && !Array.isArray(value)
    && !Buffer.isBuffer(value);
}

export function clone(value) {
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof ObjectId || value instanceof RegExp) return value;
  if (Array.isArray(value)) return value.map(clone);
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)]));
  return value;
}

function getPath(doc, path) {
  return path.split(".").reduce((value, key) => (value === null || value === undefined ? undefined : value[key]), doc);
}

function setPath(doc, path, value) {
  const keys = path.split(".");
  let target = doc;
  for (const key of keys.slice(0, -1)) {
    if (target[key] === null || typeof target[key] !== "object") target[key] = {};
    target = target[key];
  }
  target[keys.at(-1)] = value;
}

function unsetPath(doc, path) {
  const keys = path.split(".");
  const parent = keys.length > 1 ? getPath(doc, keys.slice(0, -1).join(".")) : doc;
  if (parent && typeof parent === "object") delete parent[keys.at(-1)];
}

function typeOrder(value) {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return 1;
  if (typeof value === "string") return 2;
  if (isPlainObject(value)) return 3;
  if (Array.isArray(value)) return 4;
  if (value instanceof ObjectId) return 5;
  if (typeof value === "boolean") return 6;
  if (value instanceof Date) return 7;
  return 8;
}

function compareValues(a, b) {
  const ta = typeOrder(a);
  const tb = typeOrder(b);
  if (ta !== tb) return ta - tb;
  if (a instanceof Date) return a.getTime() - b.getTime();
  if (a instanceof ObjectId) return String(a).localeCompare(String(b));
  if (typeof a === "number") return a - b;
  if (typeof a === "boolean") return Number(a) - Number(b);
  if (typeof a === "string") return a < b ? -1 : a > b ? 1 : 0;
  return 0;
}

function equalValues(a, b) {
  const aEmpty = a === null || a === undefined;
  const bEmpty = b === null || b === undefined;
  if (aEmpty || bEmpty) return aEmpty && bEmpty;
  if (a instanceof ObjectId || b instanceof ObjectId) return String(a) === String(b);
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (Array.isArray(a) && !Array.isArray(b)) return a.some((item) => equalValues(item, b));
  if ((isPlainObject(a) || Array.isArray(a)) && (isPlainObject(b) || Array.isArray(b))) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return a === b;
}

// Comparaisons Mongo : uniquement entre valeurs du même type (un champ null
// ne vérifie jamais { $lt: date }).
function comparable(value, argument) {
  return value !== null && value !== undefined && typeOrder(value) === typeOrder(argument);
}

function matchType(value, type) {
  switch (type) {
    case "string": return typeof value === "string";
    case "date": return value instanceof Date;
    case "objectId": return value instanceof ObjectId;
    case "number": case "int": case "double": return typeof value === "number";
    case "bool": return typeof value === "boolean";
    case "null": return value === null;
    case "object": return isPlainObject(value);
    case "array": return Array.isArray(value);
    default: throw new Error(`$type non pris en charge : ${type}`);
  }
}

function isOperatorObject(condition) {
  return isPlainObject(condition) && Object.keys(condition).length > 0 && Object.keys(condition).every((key) => key.startsWith("$"));
}

function matchCondition(value, condition) {
  if (condition instanceof RegExp) {
    return Array.isArray(value) ? value.some((item) => typeof item === "string" && condition.test(item)) : typeof value === "string" && condition.test(value);
  }
  if (!isOperatorObject(condition)) return equalValues(value, condition);
  return Object.entries(condition).every(([operator, argument]) => {
    switch (operator) {
      case "$eq": return equalValues(value, argument);
      case "$ne": return !equalValues(value, argument);
      case "$gt": return comparable(value, argument) && compareValues(value, argument) > 0;
      case "$gte": return comparable(value, argument) && compareValues(value, argument) >= 0;
      case "$lt": return comparable(value, argument) && compareValues(value, argument) < 0;
      case "$lte": return comparable(value, argument) && compareValues(value, argument) <= 0;
      case "$in": return argument.some((item) => (item instanceof RegExp ? matchCondition(value, item) : equalValues(value, item)));
      case "$nin": return !argument.some((item) => equalValues(value, item));
      case "$exists": return argument ? value !== undefined : value === undefined;
      case "$type": return matchType(value, argument);
      case "$not": return !matchCondition(value, argument);
      case "$regex": {
        const pattern = argument instanceof RegExp ? argument : new RegExp(argument, condition.$options || "");
        return typeof value === "string" && pattern.test(value);
      }
      case "$options": return true;
      default: throw new Error(`Opérateur non pris en charge : ${operator}`);
    }
  });
}

export function matches(doc, filter = {}) {
  return Object.entries(filter || {}).every(([key, condition]) => {
    if (key === "$or") return condition.some((part) => matches(doc, part));
    if (key === "$and") return condition.every((part) => matches(doc, part));
    if (key === "$nor") return !condition.some((part) => matches(doc, part));
    return matchCondition(getPath(doc, key), condition);
  });
}

function sortDocs(docs, sort) {
  if (!sort) return docs;
  const entries = typeof sort === "string"
    ? sort.split(/\s+/).filter(Boolean).map((field) => (field.startsWith("-") ? [field.slice(1), -1] : [field, 1]))
    : Object.entries(sort).map(([field, direction]) => [field, direction === -1 || direction === "desc" || direction === "descending" ? -1 : 1]);
  return [...docs].sort((a, b) => {
    for (const [field, direction] of entries) {
      const result = compareValues(getPath(a, field), getPath(b, field));
      if (result !== 0) return result * direction;
    }
    return 0;
  });
}

function applyUpdate(doc, update, { isInsert }) {
  const operators = Object.keys(update || {}).some((key) => key.startsWith("$")) ? update : { $set: update };
  for (const [operator, fields] of Object.entries(operators)) {
    for (const [path, value] of Object.entries(fields || {})) {
      switch (operator) {
        case "$set": setPath(doc, path, clone(value)); break;
        case "$setOnInsert": if (isInsert) setPath(doc, path, clone(value)); break;
        case "$unset": unsetPath(doc, path); break;
        case "$inc": setPath(doc, path, (Number(getPath(doc, path)) || 0) + value); break;
        case "$max": {
          const current = getPath(doc, path);
          if (current === null || current === undefined || compareValues(value, current) > 0) setPath(doc, path, clone(value));
          break;
        }
        case "$min": {
          const current = getPath(doc, path);
          if (current === null || current === undefined || compareValues(value, current) < 0) setPath(doc, path, clone(value));
          break;
        }
        case "$push": {
          const current = getPath(doc, path);
          // { $each, $slice } (liste bornée) ou une valeur seule.
          const each = isPlainObject(value) && Array.isArray(value.$each) ? value.$each.map(clone) : [clone(value)];
          let next = [...(Array.isArray(current) ? current : []), ...each];
          if (isPlainObject(value) && Number.isInteger(value.$slice)) {
            next = value.$slice < 0 ? next.slice(value.$slice) : next.slice(0, value.$slice);
          }
          setPath(doc, path, next);
          break;
        }
        default: throw new Error(`Mise à jour non prise en charge : ${operator}`);
      }
    }
  }
}

// Champs d'égalité du filtre, repris dans le document inséré par un upsert.
function filterSeed(filter) {
  const seed = {};
  for (const [key, condition] of Object.entries(filter || {})) {
    if (key.startsWith("$") || condition instanceof RegExp || isOperatorObject(condition)) continue;
    setPath(seed, key, clone(condition));
  }
  return seed;
}

function duplicateKeyError(model, index) {
  const error = new Error(`E11000 duplicate key error collection: ${model.modelName} index: ${Object.keys(index).join("_")}`);
  error.code = 11000;
  return error;
}

export function createFakeDb(t, models) {
  const collections = new Map();
  const timestamps = new Map();
  const uniqueIndexes = new Map();
  const now = () => new Date();

  for (const model of models) {
    collections.set(model, []);
    timestamps.set(model, Boolean(model.schema.options.timestamps));
    uniqueIndexes.set(model, model.schema.indexes().filter(([, options]) => options?.unique));
  }

  function docsOf(model) {
    return collections.get(model);
  }

  function checkUnique(model, candidate, ignore) {
    for (const [fields, options] of uniqueIndexes.get(model)) {
      if (options.partialFilterExpression && !matches(candidate, options.partialFilterExpression)) continue;
      const keys = Object.keys(fields);
      if (options.sparse && keys.some((key) => getPath(candidate, key) === undefined)) continue;
      const conflict = docsOf(model).some((other) => other !== ignore
        && (!options.partialFilterExpression || matches(other, options.partialFilterExpression))
        && keys.every((key) => equalValues(getPath(other, key), getPath(candidate, key))));
      if (conflict) throw duplicateKeyError(model, fields);
    }
  }

  // Document complet : valeurs par défaut, conversions et validation du schéma.
  async function materialize(model, raw, { validate = true } = {}) {
    const instance = new model(raw);
    if (validate) await instance.validate();
    const doc = instance.toObject({ depopulate: true, virtuals: false, versionKey: false });
    if (timestamps.get(model)) {
      const stamp = now();
      doc.createdAt = raw.createdAt ? new Date(raw.createdAt) : stamp;
      doc.updatedAt = raw.updatedAt ? new Date(raw.updatedAt) : stamp;
    }
    return doc;
  }

  async function insert(model, raw, options) {
    const doc = await materialize(model, raw, options);
    checkUnique(model, doc, null);
    docsOf(model).push(doc);
    return doc;
  }

  function touch(model, doc, options) {
    if (timestamps.get(model) && options?.timestamps !== false) doc.updatedAt = now();
  }

  async function updateDocument(model, doc, update, options) {
    const next = clone(doc);
    applyUpdate(next, update, { isInsert: false });
    touch(model, next, options);
    checkUnique(model, next, doc);
    Object.keys(doc).forEach((key) => delete doc[key]);
    Object.assign(doc, next);
    return doc;
  }

  async function upsertDocument(model, filter, update) {
    const seed = filterSeed(filter);
    applyUpdate(seed, update, { isInsert: true });
    return insert(model, seed, { validate: false });
  }

  function query(produce) {
    const state = { sort: null, skip: 0, limit: Infinity };
    const chain = {
      select() { return chain; },
      lean() { return chain; },
      populate() { return chain; },
      collation() { return chain; },
      session() { return chain; },
      allowDiskUse() { return chain; },
      setOptions() { return chain; },
      sort(sort) { state.sort = sort; return chain; },
      skip(count) { state.skip = Number(count) || 0; return chain; },
      limit(count) { state.limit = Number(count) || Infinity; return chain; },
      exec() { return Promise.resolve().then(() => produce(state)); },
      then(resolve, reject) { return chain.exec().then(resolve, reject); },
      catch(reject) { return chain.exec().catch(reject); },
    };
    return chain;
  }

  function selectDocs(model, filter, state) {
    const found = sortDocs(docsOf(model).filter((doc) => matches(doc, filter)), state.sort);
    return found.slice(state.skip, state.skip + state.limit);
  }

  for (const model of models) {
    t.mock.method(model, "find", (filter = {}) => query((state) => selectDocs(model, filter, state).map(clone)));
    t.mock.method(model, "findOne", (filter = {}) => query((state) => {
      const [doc] = selectDocs(model, filter, { ...state, limit: 1 });
      return doc ? clone(doc) : null;
    }));
    t.mock.method(model, "findById", (id) => query(() => {
      const doc = docsOf(model).find((item) => equalValues(item._id, id));
      return doc ? clone(doc) : null;
    }));
    t.mock.method(model, "countDocuments", (filter = {}) => query(() => docsOf(model).filter((doc) => matches(doc, filter)).length));
    t.mock.method(model, "distinct", (field, filter = {}) => query(() => {
      const values = new Map();
      for (const doc of docsOf(model).filter((item) => matches(item, filter))) {
        const value = getPath(doc, field);
        for (const item of Array.isArray(value) ? value : [value]) {
          if (item === undefined) continue;
          values.set(item instanceof Date ? `d${item.getTime()}` : `${typeof item}:${String(item)}`, item);
        }
      }
      return [...values.values()];
    }));
    t.mock.method(model, "exists", (filter = {}) => query(() => {
      const doc = docsOf(model).find((item) => matches(item, filter));
      return doc ? { _id: doc._id } : null;
    }));
    t.mock.method(model, "findOneAndUpdate", (filter = {}, update = {}, options = {}) => query(async (state) => {
      const [doc] = sortDocs(docsOf(model).filter((item) => matches(item, filter)), options.sort || state.sort);
      const returnAfter = options.returnDocument === "after" || options.new === true;
      if (!doc) {
        if (!options.upsert) return null;
        const inserted = await upsertDocument(model, filter, update);
        return returnAfter ? clone(inserted) : null;
      }
      const before = clone(doc);
      await updateDocument(model, doc, update, options);
      return returnAfter ? clone(doc) : before;
    }));
    t.mock.method(model, "findByIdAndUpdate", (id, update = {}, options = {}) => model.findOneAndUpdate({ _id: id }, update, options));
    t.mock.method(model, "updateOne", (filter = {}, update = {}, options = {}) => query(async () => {
      const doc = docsOf(model).find((item) => matches(item, filter));
      if (!doc) {
        if (!options.upsert) return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 0, upsertedId: null };
        const inserted = await upsertDocument(model, filter, update);
        return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: inserted._id };
      }
      await updateDocument(model, doc, update, options);
      return { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0, upsertedId: null };
    }));
    t.mock.method(model, "updateMany", (filter = {}, update = {}, options = {}) => query(async () => {
      const hits = docsOf(model).filter((item) => matches(item, filter));
      for (const doc of hits) await updateDocument(model, doc, update, options);
      return { acknowledged: true, matchedCount: hits.length, modifiedCount: hits.length };
    }));
    t.mock.method(model, "deleteMany", (filter = {}) => query(() => {
      const docs = docsOf(model);
      const kept = docs.filter((item) => !matches(item, filter));
      const deletedCount = docs.length - kept.length;
      docs.splice(0, docs.length, ...kept);
      return { acknowledged: true, deletedCount };
    }));
    t.mock.method(model, "deleteOne", (filter = {}) => query(() => {
      const docs = docsOf(model);
      const index = docs.findIndex((item) => matches(item, filter));
      if (index >= 0) docs.splice(index, 1);
      return { acknowledged: true, deletedCount: index >= 0 ? 1 : 0 };
    }));
    t.mock.method(model, "create", async (input) => {
      if (Array.isArray(input)) {
        const created = [];
        for (const raw of input) created.push(clone(await insert(model, raw)));
        return created;
      }
      return clone(await insert(model, input));
    });
    t.mock.method(model, "insertMany", async (input, options = {}) => {
      const inserted = [];
      const writeErrors = [];
      for (const [index, raw] of (Array.isArray(input) ? input : [input]).entries()) {
        try {
          inserted.push(clone(await insert(model, raw)));
        } catch (error) {
          if (options.ordered !== false) throw error;
          writeErrors.push({ index, code: error.code, errmsg: error.message });
        }
      }
      if (writeErrors.length) {
        const error = new Error("insertMany write errors");
        error.code = writeErrors[0].code;
        error.writeErrors = writeErrors;
        error.insertedDocs = inserted;
        throw error;
      }
      return inserted;
    });
    t.mock.method(model, "aggregate", () => {
      throw new Error("aggregate n'est pas pris en charge par la base de test en mémoire.");
    });
  }

  return {
    docs: docsOf,
    /** Insère des documents tels quels (valeurs par défaut appliquées, sans validation). */
    async seed(model, raws) {
      const list = Array.isArray(raws) ? raws : [raws];
      const created = [];
      for (const raw of list) created.push(await insert(model, raw, { validate: false }));
      return Array.isArray(raws) ? created : created[0];
    },
    find(model, filter = {}) {
      return docsOf(model).filter((doc) => matches(doc, filter));
    },
    findOne(model, filter = {}) {
      return docsOf(model).find((doc) => matches(doc, filter)) || null;
    },
  };
}
