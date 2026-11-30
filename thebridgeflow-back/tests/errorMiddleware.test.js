import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import multer from "multer";
import {
  GENERIC_SERVER_ERROR_MESSAGE, errorHandler, notFound, resolveError,
} from "../middleware/error.middleware.js";
import { withFileSizeLimit } from "../middleware/upload.middleware.js";

function createResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

// Exécute errorHandler avec NODE_ENV donné ; console.error capturé (logs 5xx).
function handle(err, nodeEnv) {
  const previousEnv = process.env.NODE_ENV;
  const originalError = console.error;
  const logs = [];
  if (nodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = nodeEnv;
  console.error = (...args) => logs.push(args);
  try {
    const res = createResponse();
    errorHandler(err, { method: "GET", originalUrl: "/api/test?token=secret" }, res, () => {});
    return { res, logs };
  } finally {
    console.error = originalError;
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
  }
}

const withStatus = (message, statusCode, extra = {}) => Object.assign(new Error(message), { statusCode, ...extra });

test("Mongoose CastError becomes 400 « Identifiant invalide. »", () => {
  const castError = new mongoose.Error.CastError("ObjectId", "abc", "_id");
  assert.deepEqual(resolveError(castError).statusCode, 400);
  const { res } = handle(castError, "production");
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, "Identifiant invalide.");
});

test("Mongoose ValidationError becomes 400 with the validation messages", async () => {
  const Model = mongoose.models.ErrorMiddlewareProbe || mongoose.model("ErrorMiddlewareProbe", new mongoose.Schema({
    title: { type: String, required: [true, "Titre requis"] },
    email: { type: String, required: [true, "Email requis"] },
  }));
  const validationError = await new Model({}).validate().catch((error) => error);
  assert.equal(validationError?.name, "ValidationError");
  const { res } = handle(validationError, "production");
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Titre requis/);
  assert.match(res.body.message, /Email requis/);
});

test("duplicate key (11000) becomes 409 without exposing the key", () => {
  const duplicate = Object.assign(new Error("E11000 duplicate key error collection: users index: email_1 dup key: { email: \"a@b.c\" }"), {
    name: "MongoServerError",
    code: 11000,
  });
  const { res } = handle(duplicate, "production");
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.message, "Cette valeur existe déjà.");
  assert.equal(res.body.code, undefined);
});

test("CORS rejection becomes 403", () => {
  const { res } = handle(new Error("Not allowed by CORS"), "production");
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.message, "Origine non autorisée.");
});

test("an explicit statusCode always wins over the mappings", () => {
  const explicit = Object.assign(withStatus("Email déjà utilisé", 409), { name: "ValidationError", errors: {} });
  assert.equal(resolveError(explicit).statusCode, 409);
  assert.equal(resolveError(explicit).message, "Email déjà utilisé");
  assert.equal(resolveError(withStatus("Not allowed by CORS", 418)).statusCode, 418);
});

test("multer LIMIT_FILE_SIZE becomes 413 with the real limit when known", () => {
  const withLimit = Object.assign(new multer.MulterError("LIMIT_FILE_SIZE", "cv"), { limit: 10 * 1024 * 1024 });
  const { res } = handle(withLimit, "production");
  assert.equal(res.statusCode, 413);
  assert.equal(res.body.message, "Le fichier dépasse la taille maximale autorisée (10 Mo).");

  const fractional = Object.assign(new multer.MulterError("LIMIT_FILE_SIZE", "cv"), { limit: 1.5 * 1024 * 1024 });
  assert.equal(resolveError(fractional).message, "Le fichier dépasse la taille maximale autorisée (1,5 Mo).");

  const unknown = new multer.MulterError("LIMIT_FILE_SIZE", "cv");
  assert.equal(resolveError(unknown).statusCode, 413);
  assert.equal(resolveError(unknown).message, "Le fichier dépasse la taille maximale autorisée.");
});

test("other multer errors keep 400 and their message", () => {
  const unexpected = new multer.MulterError("LIMIT_UNEXPECTED_FILE", "avatar");
  const { res } = handle(unexpected, "production");
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, "Unexpected file field");
  assert.equal(res.body.code, "LIMIT_UNEXPECTED_FILE");
  assert.equal(res.body.field, "avatar");
});

test("withFileSizeLimit adds the configured limit to LIMIT_FILE_SIZE only", () => {
  const received = [];
  const fakeUpload = (error) => (req, res, next) => next(error);
  withFileSizeLimit(fakeUpload(new multer.MulterError("LIMIT_FILE_SIZE", "cv")), 5 * 1024 * 1024)({}, {}, (error) => received.push(error));
  withFileSizeLimit(fakeUpload(new multer.MulterError("LIMIT_FILE_COUNT")), 5 * 1024 * 1024)({}, {}, (error) => received.push(error));
  withFileSizeLimit(fakeUpload(undefined), 5 * 1024 * 1024)({}, {}, (error) => received.push(error));
  assert.equal(received[0].limit, 5 * 1024 * 1024);
  assert.equal(resolveError(received[0]).message, "Le fichier dépasse la taille maximale autorisée (5 Mo).");
  assert.equal(received[1].limit, undefined);
  assert.equal(received[2], undefined);
});

test("unexpected 5xx: generic message in production, full detail logged", () => {
  const crash = new TypeError("Cannot read properties of undefined (reading 'x')");
  crash.code = "ERR_INTERNAL";
  const { res, logs } = handle(crash, "production");
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { message: GENERIC_SERVER_ERROR_MESSAGE });
  assert.equal(logs.length, 1);
  assert.equal(logs[0][1], crash);
  assert.equal(String(logs[0][0]).includes("secret"), false);
});

test("unexpected 5xx keeps the detailed message outside production", () => {
  const crash = new Error("Mongo connection lost");
  const dev = handle(crash, "development");
  assert.equal(dev.res.statusCode, 500);
  assert.equal(dev.res.body.message, "Mongo connection lost");
  assert.equal(dev.res.body.stack, crash.stack);
  assert.equal(dev.logs.length, 1);

  const unset = handle(crash, undefined);
  assert.equal(unset.res.body.message, "Mongo connection lost");
  assert.equal(unset.res.body.stack, undefined);
});

test("intentional 5xx messages written by the app stay visible in production", () => {
  const unavailable = withStatus("Assistant IA temporairement indisponible.", 503, { code: "AI_UNAVAILABLE" });
  const { res, logs } = handle(unavailable, "production");
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { message: "Assistant IA temporairement indisponible.", code: "AI_UNAVAILABLE" });
  assert.equal(logs.length, 1);

  // Erreur http-errors 5xx (expose: false) : jamais exposée.
  const httpError = withStatus("Internal detail", 500, { expose: false });
  assert.equal(handle(httpError, "production").res.body.message, GENERIC_SERVER_ERROR_MESSAGE);
});

test("4xx errors keep their message, code and field as before", () => {
  const badField = withStatus("Email invalide.", 400, { code: "INVALID_EMAIL", field: "email" });
  const { res, logs } = handle(badField, "production");
  assert.deepEqual(res.body, { message: "Email invalide.", code: "INVALID_EMAIL", field: "email" });
  assert.equal(logs.length, 0);

  let forwarded;
  notFound({ originalUrl: "/api/missing" }, {}, (error) => { forwarded = error; });
  assert.equal(handle(forwarded, "production").res.statusCode, 404);
  assert.equal(handle(forwarded, "production").res.body.message, "Not Found - /api/missing");
});
