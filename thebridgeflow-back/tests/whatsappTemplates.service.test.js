import assert from "node:assert/strict";
import test from "node:test";
import {
  TEMPLATE_BODY_MAX_LENGTH,
  buildWhatsAppTemplateMessage,
  cleanTemplateVariable,
  parseWhatsAppTemplate,
} from "../services/whatsappTemplates.service.js";

const body = (text, example) => ({ type: "BODY", text, ...(example ? { example } : {}) });

test("positional variables are listed in numeric order with Meta's examples", () => {
  const template = parseWhatsAppTemplate({
    name: "ordre",
    language: "fr",
    status: "APPROVED",
    category: "UTILITY",
    components: [body("{{2}} puis {{1}}, encore {{2}} et {{10}}", { body_text: [["un", "deux", "", "", "", "", "", "", "", "dix"]] })],
  });
  assert.equal(template.parameterFormat, "POSITIONAL");
  assert.deepEqual(template.variables.map(({ key, example }) => [key, example]), [["1", "un"], ["2", "deux"], ["10", "dix"]]);
  assert.equal(template.supported, true);
});

test("named variables are detected even when parameter_format is missing", () => {
  const template = parseWhatsAppTemplate({ name: "n", language: "fr", components: [body("Bonjour {{prenom}}")] });
  assert.equal(template.parameterFormat, "NAMED");
  assert.deepEqual(template.variables.map((variable) => variable.key), ["prenom"]);
});

test("unsupported components are flagged with a French reason (media header, copy code, OTP, flow, carousel)", () => {
  const cases = [
    [{ type: "HEADER", format: "DOCUMENT" }, /document/],
    [{ type: "BUTTONS", buttons: [{ type: "COPY_CODE", example: "X" }] }, /copy_code/],
    [{ type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE" }] }, /otp/],
    [{ type: "BUTTONS", buttons: [{ type: "FLOW", text: "Formulaire" }] }, /flow/],
    [{ type: "CAROUSEL", cards: [] }, /carousel/],
    [{ type: "HEADER", format: "TEXT", text: "{{1}} et {{2}}" }, /plusieurs variables/],
  ];
  for (const [component, reason] of cases) {
    const template = parseWhatsAppTemplate({ name: "x", language: "fr", status: "APPROVED", category: "UTILITY", components: [component, body("Texte")] });
    assert.equal(template.supported, false, JSON.stringify(component));
    assert.match(template.unsupportedReason, reason);
    assert.match(template.unsupportedReason, /^[A-ZÉ]/);
  }
  assert.equal(parseWhatsAppTemplate({ name: "vide", language: "fr", components: [] }).supported, false);
});

test("variables are cleaned like Meta requires (no newline, tab or run of spaces)", () => {
  assert.equal(cleanTemplateVariable("  a\nb\t\tc    d  "), "a b c d");
  assert.equal(cleanTemplateVariable(42), "");
  assert.equal(cleanTemplateVariable(undefined), "");
});

test("the rendered body is limited to 1024 characters", () => {
  const template = parseWhatsAppTemplate({ name: "long", language: "fr", status: "APPROVED", category: "UTILITY", components: [body("Réponse : {{1}} {{2}}")] });
  // Chaque variable reste sous 1000 caractères, mais le corps rendu dépasse 1024.
  const half = "x".repeat(TEMPLATE_BODY_MAX_LENGTH / 2);
  const tooLong = buildWhatsAppTemplateMessage(template, { 1: half, 2: half }, "21622345678");
  assert.deepEqual(tooLong.missing, []);
  assert.equal(tooLong.payload, undefined);
  assert.match(tooLong.message, /1024/);
  const ok = buildWhatsAppTemplateMessage(template, { 1: "court", 2: "aussi" }, "21622345678");
  assert.equal(ok.text, "Réponse : court aussi");
  assert.equal(ok.payload.to, "21622345678");
});

test("a template without variables is sent without components", () => {
  const template = parseWhatsAppTemplate({ name: "fixe", language: "fr_FR", status: "APPROVED", category: "UTILITY", components: [body("Merci pour votre message.")] });
  const built = buildWhatsAppTemplateMessage(template, {}, "21622345678");
  assert.deepEqual(built.payload.template, { name: "fixe", language: { code: "fr_FR" } });
});
