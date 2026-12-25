import { acquireGraphApiSlot, describeSendError } from "./whatsappCloud.service.js";
import { whatsappApiConfig } from "../utils/whatsappConfig.js";
import { parseWhatsAppApiError } from "../utils/whatsappErrors.js";
import { normalizeWhatsAppPhone } from "../utils/whatsappPhone.js";

/* ── Modèles WhatsApp (fenêtre de 24 h fermée) ───────────────────────────────
   Liste lue chez Meta (GET /<WA_WABA_ID>/message_templates), gardée 10 min en
   mémoire. Seuls les modèles APPROVED de catégorie UTILITY sont proposés à
   l'admin : Meta peut refuser un modèle ou le reclasser en MARKETING, la
   catégorie et le statut réellement renvoyés sont donc journalisés à chaque
   lecture, et les autres modèles sont rendus à part (« ignored ») pour que
   l'interface explique pourquoi la liste est vide. */

const CACHE_TTL_MS = 10 * 60_000;
const MAX_PAGES = 5;
// Même délai que les envois de messages.
const REQUEST_TIMEOUT_MS = 20_000;
const TEMPLATE_FIELDS = "name,language,status,category,components,parameter_format";
const GRAPH_ORIGIN = "https://graph.facebook.com";

export const TEMPLATE_VARIABLE_MAX_LENGTH = 1000;
export const TEMPLATE_BODY_MAX_LENGTH = 1024;

const PLACEHOLDER_PATTERN = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

let cache = null;    // { key, fetchedAt, raw }
let inflight = null; // { key, promise }

function present(value) {
  return typeof value === "string" && value.trim() !== "";
}

export function whatsappWabaId(env = process.env) {
  return present(env.WA_WABA_ID) ? env.WA_WABA_ID.trim() : "";
}

/** Liste des modèles lisible : WA_WABA_ID et WA_TOKEN renseignés. */
export function isWhatsAppTemplateListConfigured(env = process.env) {
  return Boolean(whatsappWabaId(env)) && present(whatsappApiConfig(env).token);
}

/** Vide le cache mémoire (tests, ou après un changement de configuration). */
export function resetWhatsAppTemplateCache() {
  cache = null;
  inflight = null;
}

function templatesUnavailable(message = "Impossible de lire les modèles WhatsApp chez Meta. Réessayez dans un instant.") {
  const error = new Error(message);
  error.statusCode = 502;
  error.code = "TEMPLATES_UNAVAILABLE";
  error.payload = { code: error.code, message };
  return error;
}

// Page suivante renvoyée par Meta : le token n'est envoyé qu'à graph.facebook.com.
function safeNextPage(next) {
  if (typeof next !== "string" || !next) return null;
  try {
    const url = new URL(next);
    return url.origin === GRAPH_ORIGIN ? url.toString() : null;
  } catch {
    return null;
  }
}

async function fetchTemplatePages(fetchImpl) {
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required.");
  const { token, apiVersion } = whatsappApiConfig();
  const headers = { Authorization: `Bearer ${token}` };
  try {
    // Même contrôle que pour les envois : le message d'origine n'est jamais
    // repris (il peut recopier le token).
    new Headers(headers);
  } catch {
    const error = new TypeError("WA_TOKEN contient un caractère interdit dans un en-tête HTTP : recopiez-le sans espace ni caractère caché.");
    error.code = "REQUEST_INVALID";
    throw error;
  }
  let url = `${GRAPH_ORIGIN}/${encodeURIComponent(apiVersion)}/${encodeURIComponent(whatsappWabaId())}/message_templates`
    + `?fields=${TEMPLATE_FIELDS}&limit=100`;
  const templates = [];
  for (let page = 0; page < MAX_PAGES && url; page += 1) {
    await acquireGraphApiSlot();
    const response = await fetchImpl(url, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    let result;
    try {
      result = await response.json();
    } catch {
      result = {};
    }
    if (!response.ok) {
      const error = new Error("WhatsApp template list request failed.");
      error.statusCode = response.status;
      error.whatsapp = parseWhatsAppApiError(result, response.status);
      throw error;
    }
    if (Array.isArray(result?.data)) templates.push(...result.data);
    url = safeNextPage(result?.paging?.next);
  }
  return templates;
}

function logFetchedTemplates(raw) {
  console.info("[whatsapp-templates] Modèles renvoyés par Meta", raw.map((template) => ({
    name: String(template?.name ?? ""),
    language: String(template?.language ?? ""),
    status: String(template?.status ?? ""),
    category: String(template?.category ?? ""),
  })));
}

async function loadRawTemplates({ refresh = false, fetchImpl = globalThis.fetch } = {}) {
  const key = `${whatsappWabaId()}|${whatsappApiConfig().apiVersion}`;
  if (!refresh && cache?.key === key && Date.now() - cache.fetchedAt.getTime() < CACHE_TTL_MS) return cache;
  if (!refresh && inflight?.key === key) return inflight.promise;
  const promise = (async () => {
    let raw;
    try {
      raw = await fetchTemplatePages(fetchImpl);
    } catch (error) {
      const info = describeSendError(error);
      console.error("[whatsapp-templates] Lecture des modèles impossible", {
        httpStatus: info.httpStatus ?? "",
        code: info.code ?? info.localCode ?? "",
        subcode: info.subcode ?? "",
        message: info.message,
        fbtraceId: info.fbtraceId,
      });
      throw templatesUnavailable();
    }
    logFetchedTemplates(raw);
    cache = { key, fetchedAt: new Date(), raw };
    return cache;
  })();
  inflight = { key, promise };
  try {
    return await promise;
  } finally {
    if (inflight?.promise === promise) inflight = null;
  }
}

/* ── Analyse d'un modèle ─────────────────────────────────────────────────── */

function placeholderNames(text) {
  const names = [];
  for (const match of String(text || "").matchAll(PLACEHOLDER_PATTERN)) {
    if (!names.includes(match[1])) names.push(match[1]);
  }
  return names;
}

function isPositionalName(name) {
  return /^[1-9]\d*$/.test(name);
}

function sortVariableNames(names, parameterFormat) {
  return parameterFormat === "POSITIONAL" ? [...names].sort((a, b) => Number(a) - Number(b)) : names;
}

function exampleText(value) {
  return typeof value === "string" && value.trim() ? value.slice(0, TEMPLATE_VARIABLE_MAX_LENGTH) : undefined;
}

// Clés des variables dans le formulaire (jamais de point : le corps des
// requêtes est nettoyé des clés contenant « . ») : corps « 1 », « 2 »… ou
// « prenom » ; en-tête « header:1 » ; bouton URL « button:<index> ».
function variableKey(component, name, buttonIndex) {
  if (component === "body") return name;
  if (component === "header") return `header:${name}`;
  return `button:${buttonIndex}`;
}

function bodyExample(component, name, parameterFormat) {
  if (parameterFormat === "NAMED") {
    const named = component?.example?.body_text_named_params;
    return exampleText(Array.isArray(named) ? named.find((item) => item?.param_name === name)?.example : undefined);
  }
  const row = component?.example?.body_text?.[0];
  return exampleText(Array.isArray(row) ? row[Number(name) - 1] : undefined);
}

function headerExample(component, name, parameterFormat) {
  if (parameterFormat === "NAMED") {
    const named = component?.example?.header_text_named_params;
    return exampleText(Array.isArray(named) ? named.find((item) => item?.param_name === name)?.example : undefined);
  }
  return exampleText(component?.example?.header_text?.[0]);
}

function urlButtonExample(button) {
  const example = exampleText(Array.isArray(button?.example) ? button.example[0] : button?.example);
  if (!example) return undefined;
  // Meta donne l'URL complète : seule la partie variable est à saisir.
  const prefix = String(button?.url || "").split("{{")[0];
  return prefix && example.startsWith(prefix) ? exampleText(example.slice(prefix.length)) : example;
}

function detectParameterFormat(raw, names) {
  const declared = String(raw?.parameter_format || "").toUpperCase();
  if (declared === "NAMED" || declared === "POSITIONAL") return declared;
  return names.every(isPositionalName) ? "POSITIONAL" : "NAMED";
}

/**
 * Modèle Meta → forme utilisée par la messagerie. `supported` est faux (avec
 * une raison en français) pour tout ce que la messagerie ne sait pas remplir :
 * en-tête média, bouton copier le code / OTP / formulaire, carrousel…
 */
export function parseWhatsAppTemplate(raw) {
  const components = Array.isArray(raw?.components) ? raw.components : [];
  const allNames = components.flatMap((component) => [
    ...placeholderNames(component?.text),
    ...(Array.isArray(component?.buttons) ? component.buttons.flatMap((button) => placeholderNames(button?.url)) : []),
  ]);
  const parameterFormat = detectParameterFormat(raw, allNames);
  const unsupported = [];
  const variables = [];
  let header = null;
  let body = "";
  let footer = "";
  const buttons = [];

  for (const component of components) {
    const type = String(component?.type || "").toUpperCase();
    if (type === "HEADER") {
      const format = String(component?.format || "TEXT").toUpperCase();
      if (format !== "TEXT") {
        header = { format, text: "" };
        unsupported.push(`en-tête ${format.toLowerCase()} (image, vidéo, document…) non pris en charge`);
        continue;
      }
      const text = String(component?.text || "");
      header = { format: "TEXT", text };
      const names = placeholderNames(text);
      if (names.length > 1) unsupported.push("en-tête avec plusieurs variables non pris en charge");
      for (const name of names) {
        variables.push({
          key: variableKey("header", name),
          name,
          placeholder: `{{${name}}}`,
          component: "header",
          example: headerExample(component, name, parameterFormat),
        });
      }
    } else if (type === "BODY") {
      body = String(component?.text || "");
      for (const name of sortVariableNames(placeholderNames(body), parameterFormat)) {
        variables.push({
          key: variableKey("body", name),
          name,
          placeholder: `{{${name}}}`,
          component: "body",
          example: bodyExample(component, name, parameterFormat),
        });
      }
    } else if (type === "FOOTER") {
      footer = String(component?.text || "");
    } else if (type === "BUTTONS") {
      const list = Array.isArray(component?.buttons) ? component.buttons : [];
      list.forEach((button, index) => {
        const buttonType = String(button?.type || "").toUpperCase();
        const text = String(button?.text || "");
        if (buttonType === "QUICK_REPLY") {
          buttons.push({ type: "quick_reply", text, url: "", hasVariable: false });
        } else if (buttonType === "URL") {
          const url = String(button?.url || "");
          const names = placeholderNames(url);
          if (names.length > 1) unsupported.push("bouton lien avec plusieurs variables non pris en charge");
          buttons.push({ type: "url", text, url, hasVariable: names.length > 0 });
          if (names.length) {
            variables.push({
              key: variableKey("button", names[0], index),
              name: names[0],
              placeholder: `{{${names[0]}}}`,
              component: "button",
              buttonIndex: index,
              example: urlButtonExample(button),
            });
          }
        } else if (buttonType === "PHONE_NUMBER") {
          buttons.push({ type: "phone_number", text, url: "", phoneNumber: String(button?.phone_number || ""), hasVariable: false });
        } else {
          unsupported.push(`bouton ${buttonType ? buttonType.toLowerCase() : "inconnu"} non pris en charge`);
        }
      });
    } else {
      unsupported.push(`composant ${type ? type.toLowerCase() : "inconnu"} non pris en charge`);
    }
  }
  if (!body) unsupported.push("modèle sans corps de message");
  if (parameterFormat === "POSITIONAL" && variables.some((variable) => variable.component !== "button" && !isPositionalName(variable.name))) {
    unsupported.push("variables nommées dans un modèle à variables numérotées");
  }

  return {
    name: String(raw?.name || ""),
    language: String(raw?.language || ""),
    status: String(raw?.status || "").toUpperCase(),
    category: String(raw?.category || "").toUpperCase(),
    parameterFormat,
    header,
    body,
    footer,
    buttons,
    variables,
    supported: unsupported.length === 0,
    unsupportedReason: unsupported.length
      ? `${unsupported[0].charAt(0).toUpperCase()}${unsupported.join(" ; ").slice(1)}.`
      : "",
  };
}

function isEligible(template) {
  return template.status === "APPROVED" && template.category === "UTILITY";
}

function templateView(template) {
  const { status, ...view } = template;
  void status;
  return view;
}

/**
 * Modèles proposés à l'admin : { configured, templates, ignored, fetchedAt }.
 * configured: false (sans appel à Meta) tant que WA_WABA_ID n'est pas défini.
 */
export async function listWhatsAppTemplates({ refresh = false, fetchImpl = globalThis.fetch } = {}) {
  if (!isWhatsAppTemplateListConfigured()) {
    return { configured: false, templates: [], ignored: [], fetchedAt: null };
  }
  const { raw, fetchedAt } = await loadRawTemplates({ refresh, fetchImpl });
  const parsed = raw.map(parseWhatsAppTemplate);
  return {
    configured: true,
    templates: parsed.filter(isEligible).map(templateView),
    ignored: parsed
      .filter((template) => !isEligible(template))
      .map(({ name, language, status, category }) => ({ name, language, status, category })),
    fetchedAt,
  };
}

/** Modèle APPROVED + UTILITY + pris en charge portant ce nom et cette langue, sinon null. */
export async function findSendableWhatsAppTemplate(name, language, { fetchImpl = globalThis.fetch } = {}) {
  if (!isWhatsAppTemplateListConfigured()) return null;
  const { raw } = await loadRawTemplates({ fetchImpl });
  const template = raw
    .map(parseWhatsAppTemplate)
    .find((item) => item.name === name && item.language === language);
  return template && isEligible(template) && template.supported ? template : null;
}

/* ── Envoi d'un modèle ───────────────────────────────────────────────────── */

/** Variable nettoyée comme l'exige Meta : ni retour à la ligne, ni tabulation, ni suite d'espaces. */
export function cleanTemplateVariable(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
}

function substitute(text, values, component) {
  return String(text || "").replace(PLACEHOLDER_PATTERN, (match, name) => {
    const key = variableKey(component, name);
    return Object.hasOwn(values, key) ? values[key] : match;
  });
}

/**
 * Prépare l'envoi d'un modèle analysé par parseWhatsAppTemplate.
 * @returns {{ missing: string[], message?: string }
 *   | { missing: [], payload: object, text: string, buttons: object[] }}
 *   missing : clés des variables vides ou trop longues (envoi refusé).
 */
export function buildWhatsAppTemplateMessage(template, rawValues, to) {
  const input = rawValues && typeof rawValues === "object" && !Array.isArray(rawValues) ? rawValues : {};
  const values = {};
  const missing = [];
  for (const variable of template.variables) {
    const value = cleanTemplateVariable(input[variable.key]);
    if (!value || value.length > TEMPLATE_VARIABLE_MAX_LENGTH) missing.push(variable.key);
    else values[variable.key] = value;
  }
  if (missing.length) {
    return {
      missing,
      message: `Chaque variable est obligatoire (${TEMPLATE_VARIABLE_MAX_LENGTH} caractères au plus).`,
    };
  }
  const headerText = template.header?.format === "TEXT" ? substitute(template.header.text, values, "header") : "";
  const bodyText = substitute(template.body, values, "body");
  if (bodyText.length > TEMPLATE_BODY_MAX_LENGTH) {
    return {
      missing: [],
      message: `Le message dépasse ${TEMPLATE_BODY_MAX_LENGTH} caractères une fois les variables remplacées : raccourcissez-les.`,
    };
  }

  const named = template.parameterFormat === "NAMED";
  const parameter = (variable) => ({
    type: "text",
    text: values[variable.key],
    ...(named ? { parameter_name: variable.name } : {}),
  });
  const components = [];
  const headerVariables = template.variables.filter((variable) => variable.component === "header");
  if (headerVariables.length) components.push({ type: "header", parameters: headerVariables.map(parameter) });
  const bodyVariables = template.variables.filter((variable) => variable.component === "body");
  if (bodyVariables.length) components.push({ type: "body", parameters: bodyVariables.map(parameter) });
  for (const variable of template.variables.filter((item) => item.component === "button")) {
    components.push({
      type: "button",
      sub_type: "url",
      index: String(variable.buttonIndex),
      parameters: [{ type: "text", text: values[variable.key] }],
    });
  }

  const buttons = template.buttons.map((button, index) => ({
    type: button.type,
    text: button.text,
    url: button.type === "url"
      ? String(button.url || "").replace(PLACEHOLDER_PATTERN, (match) => values[variableKey("button", "", index)] ?? match)
      : "",
  }));

  const phone = normalizeWhatsAppPhone(to);
  if (!phone) throw new TypeError("A valid Tunisian WhatsApp number is required.");
  return {
    missing: [],
    payload: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone,
      type: "template",
      template: {
        name: template.name,
        language: { code: template.language },
        ...(components.length ? { components } : {}),
      },
    },
    text: [headerText, bodyText, template.footer].filter((part) => part && part.trim()).join("\n\n").slice(0, 4096),
    buttons,
  };
}
