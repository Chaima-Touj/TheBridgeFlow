export function notFound(req, res, next) {
  const err = new Error(`Not Found - ${req.originalUrl}`);
  err.statusCode = 404;
  next(err);
}

export const GENERIC_SERVER_ERROR_MESSAGE = "Erreur serveur. Réessayez plus tard.";

// « 5 Mo », « 10 Mo », « 1,5 Mo » : taille lisible pour le message Multer.
function formatFileSize(bytes) {
  const megabytes = bytes / (1024 * 1024);
  const rounded = Number.isInteger(megabytes) ? String(megabytes) : megabytes.toFixed(1).replace(".", ",");
  return `${rounded} Mo`;
}

// Messages de validation Mongoose (« Titre requis », etc.), sans doublon.
function validationMessage(err) {
  const messages = Object.values(err.errors || {})
    .map((item) => (typeof item?.message === "string" ? item.message.trim() : ""))
    .filter(Boolean);
  const unique = [...new Set(messages)];
  return unique.length ? unique.join(" ; ") : "Les données envoyées sont invalides.";
}

/* Statut HTTP + message à renvoyer pour une erreur (fonction PURE, testée
   dans tests/errorMiddleware.test.js). Un statusCode posé explicitement par
   le code de l'application est toujours respecté ; sinon les erreurs connues
   (Mongoose, MongoDB, CORS) reçoivent un statut client adapté au lieu d'un 500. */
export function resolveError(err) {
  const explicitStatus = Number.isInteger(err?.statusCode) ? err.statusCode : null;
  let statusCode = explicitStatus || 500;
  let message = err?.message || "Server Error";

  if (!explicitStatus) {
    if (err?.name === "CastError") {
      // Identifiant mal formé (ex. /api/news/abc) : erreur du client, pas du serveur.
      statusCode = 400;
      message = "Identifiant invalide.";
    } else if (err?.name === "ValidationError" && err.errors) {
      statusCode = 400;
      message = validationMessage(err);
    } else if (err?.code === 11000) {
      // Index unique (MongoServerError E11000) : conflit, sans exposer la clé.
      statusCode = 409;
      message = "Cette valeur existe déjà.";
    } else if (err?.message === "Not allowed by CORS") {
      // Origine refusée par le middleware cors (server.js).
      statusCode = 403;
      message = "Origine non autorisée.";
    }
  }

  // Erreurs spécifiques Multer
  if (err?.name === "MulterError") {
    statusCode = 400;
    if (err.code === "LIMIT_FILE_SIZE") {
      statusCode = 413;
      // Limite réelle quand l'upload la fournit (voir upload.middleware.js).
      message = Number.isFinite(err.limit) && err.limit > 0
        ? `Le fichier dépasse la taille maximale autorisée (${formatFileSize(err.limit)}).`
        : "Le fichier dépasse la taille maximale autorisée.";
    }
  }

  return { statusCode, message, explicitStatus };
}

export function errorHandler(err, req, res, next) {
  const { statusCode, message, explicitStatus } = resolveError(err);
  const isProduction = process.env.NODE_ENV === "production";

  // Erreur serveur : détail complet (pile comprise) dans les logs uniquement.
  // Chemin sans query string (termes de recherche, jetons éventuels).
  if (statusCode >= 500) {
    const path = String(req?.originalUrl || "").split("?")[0];
    console.error(`[error] ${req?.method || ""} ${path} → ${statusCode}`, err);
  }

  // En production, une erreur 5xx inattendue (exception, panne MongoDB, bug)
  // ne renvoie qu'un message générique : jamais de détail interne au client.
  // Les messages 5xx écrits volontairement par l'application (statusCode posé
  // explicitement, ex. « Échec de l'envoi de l'email… », « Assistant IA
  // temporairement indisponible. ») restent affichés, ils ne révèlent rien.
  const hideDetails = isProduction && statusCode >= 500 && (!explicitStatus || err?.expose === false);

  const payload = { message: hideDetails ? GENERIC_SERVER_ERROR_MESSAGE : message };
  // Code métier optionnel (ex: "AI_CONVERSATION_LIMIT_REACHED") — permet au
  // frontend de distinguer un cas attendu d'une erreur générique sans avoir à
  // comparer le texte du message.
  if (!hideDetails && err?.code && typeof err.code === "string") payload.code = err.code;
  // Champ en erreur (validations qui le précisent) : le frontend peut alors
  // afficher un message traduit sous le bon champ.
  if (statusCode === 400 && typeof err?.field === "string") payload.field = err.field;
  if (process.env.NODE_ENV === "development") payload.stack = err?.stack;
  // Réponse déjà commencée (flux interrompu) : Express ferme la connexion.
  if (res.headersSent) return next(err);
  res.status(statusCode).json(payload);
}
