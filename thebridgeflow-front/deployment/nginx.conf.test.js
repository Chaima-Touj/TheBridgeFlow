import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

// La map $spa_route de nginx.conf doit suivre les routes de src/App.jsx :
// une route oubliée répondrait 404 aux robots alors que la page existe.
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const conf = read("./nginx.conf");
const app = read("../src/App.jsx");
const indexHtml = read("../index.html");

const mapBlock = conf.match(/map \$uri \$spa_route \{([\s\S]*?)\n\}/)?.[1] ?? "";
// Les regex PCRE utilisées ici ont la même syntaxe en JavaScript.
const routeRegexes = [...mapBlock.matchAll(/^\s*"(~\*?)([^"]+)"\s+1;/gm)]
  .map(([, operator, source]) => new RegExp(source, operator === "~*" ? "i" : ""));
const isKnownRoute = (path) => routeRegexes.some((regex) => regex.test(path));

const appRoutes = [...app.matchAll(/<Route\s+path="([^"]+)"/g)]
  .map(([, path]) => path)
  .filter((path) => path !== "*");

test("nginx route map is present", () => {
  assert.ok(routeRegexes.length > 0);
  assert.ok(appRoutes.length > 0);
});

test("every App.jsx route is answered with 200 by nginx", () => {
  for (const route of appRoutes) {
    const sample = route.replace(/:email\b/g, "user@mail.com").replace(/:[A-Za-z]+/g, "abc123");
    const variants = sample === "/" ? ["/"] : [sample, `${sample}/`];
    for (const path of variants) assert.ok(isKnownRoute(path), `${route} -> ${path}`);
  }
});

test("unknown paths get a real 404", () => {
  for (const path of [
    "/nope",
    "/wp-login.php",
    "/login/extra",
    "/formations/a/b",
    "/reset-password",
    "/reset-password/",
    "/newsletter/unsubscribe",
    "/events/abc/other",
    "/formulaire-event/abc/extra",
    "/opendoor/extra",
    "/ceremonie/archives/2025/extra",
    "/dashboard",
    "/dashboard/other",
    "/api/formations",
  ]) {
    assert.equal(isKnownRoute(path), false, path);
  }
});

/* ── Lecture de la configuration ──────────────────────────────────────────────
   Petit analyseur (directives, blocs, chaînes entre guillemets, commentaires)
   suffisant pour ce fichier : les tests ci-dessous vérifient la structure
   réelle et non une recherche de texte. */
function tokenize(source) {
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    if (/\s/.test(char)) { i += 1; continue; }
    if (char === "#") { while (i < source.length && source[i] !== "\n") i += 1; continue; }
    if (char === "{" || char === "}" || char === ";") { tokens.push(char); i += 1; continue; }
    if (char === '"' || char === "'") {
      let value = "";
      i += 1;
      while (i < source.length && source[i] !== char) {
        if (source[i] === "\\" && i + 1 < source.length) { value += source[i] + source[i + 1]; i += 2; continue; }
        value += source[i];
        i += 1;
      }
      i += 1;
      tokens.push({ word: value });
      continue;
    }
    let word = "";
    while (i < source.length && !/[\s;{}]/.test(source[i])) { word += source[i]; i += 1; }
    tokens.push({ word });
  }
  return tokens;
}

function parseBlock(tokens, state = { pos: 0 }) {
  const directives = [];
  let words = [];
  while (state.pos < tokens.length) {
    const token = tokens[state.pos];
    state.pos += 1;
    if (token === ";") { directives.push({ name: words[0], args: words.slice(1) }); words = []; }
    else if (token === "{") {
      directives.push({ name: words[0], args: words.slice(1), block: parseBlock(tokens, state) });
      words = [];
    } else if (token === "}") return directives;
    else words.push(token.word);
  }
  assert.equal(words.length, 0, "directive sans « ; » final");
  return directives;
}

const parsed = parseBlock(tokenize(conf));
const server = parsed.find((d) => d.name === "server")?.block ?? [];
const locations = server.filter((d) => d.name === "location");
const locationKey = (d) => d.args.join(" ");
const location = (key) => locations.find((d) => locationKey(d) === key)?.block;
const directives = (block, name) => (block ?? []).filter((d) => d.name === name);
const directive = (block, name) => directives(block, name)[0];
const headersOf = (block) => Object.fromEntries(directives(block, "add_header").map((d) => [d.args[0].toLowerCase(), d.args.slice(1)]));

test("nginx.conf parses into one server with the expected locations", () => {
  assert.equal(parsed.filter((d) => d.name === "server").length, 1);
  for (const key of [
    "= /", "/", "= /webhooks/whatsapp", "@spa", "~* ^/faq/?$", "~* ^/conditions/?$", "= /__link_preview", "= /__seo_head",
    "@seo_head_fallback", "= /llms.txt", "= /llms-full.txt", "@seo_text_unavailable", "= /index.html", "^~ /assets/",
  ]) assert.ok(location(key), `location ${key}`);
  // Une location définie deux fois serait refusée par nginx -t.
  const keys = locations.map(locationKey);
  assert.equal(new Set(keys).size, keys.length);
});

/* ── Choix de la location par nginx ───────────────────────────────────────────
   Même algorithme que nginx : « = » exact, puis préfixe le plus long (« ^~ »
   arrête la recherche), puis regex dans l'ordre du fichier, sinon le préfixe. */
function selectLocation(uri) {
  const plain = locations.filter((d) => !d.args[0].startsWith("@"));
  const exact = plain.find((d) => d.args[0] === "=" && d.args[1] === uri);
  if (exact) return locationKey(exact);
  const prefixes = plain
    .filter((d) => d.args.length === 1 || d.args[0] === "^~")
    .map((d) => ({ d, prefix: d.args.at(-1) }))
    .filter(({ prefix }) => uri.startsWith(prefix))
    .sort((a, b) => b.prefix.length - a.prefix.length);
  const longest = prefixes[0]?.d;
  if (longest?.args[0] === "^~") return locationKey(longest);
  const regex = plain.find((d) => (d.args[0] === "~" || d.args[0] === "~*")
    && new RegExp(d.args[1], d.args[0] === "~*" ? "i" : "").test(uri));
  if (regex) return locationKey(regex);
  return longest ? locationKey(longest) : null;
}

test("each URL is handled by the intended location", () => {
  const expected = {
    "/": "= /",
    "/index.html": "= /index.html",
    "/llms.txt": "= /llms.txt",
    "/llms-full.txt": "= /llms-full.txt",
    "/faq": "~* ^/faq/?$",
    "/FAQ/": "~* ^/faq/?$",
    "/conditions": "~* ^/conditions/?$",
    "/Conditions/": "~* ^/conditions/?$",
    "/faqs": "/",
    "/faq/x": "/",
    "/conditions-generales": "/",
    "/assets/index-abc123.js": "^~ /assets/",
    "/sw.js": "~ ^/(?:sw\\.js|registerSW\\.js|manifest\\.webmanifest|workbox-[A-Za-z0-9_-]+\\.js)$",
    "/og-default.png": "~* \\.(?:css|js|jpg|jpeg|gif|png|ico|svg|webp|avif|woff|woff2|ttf|otf|mp4|webm)$",
    "/robots.txt": "/",
    "/f6cd95100ef60ee0188fe803f245138e.txt": "/",
    "/formations/devops": "/",
    "/__seo_head": "= /__seo_head",
  };
  for (const [uri, key] of Object.entries(expected)) assert.equal(selectLocation(uri), key, uri);
});

/* ── En-têtes : add_header n'est hérité que sans add_header local ───────────── */
const SECURITY_HEADERS = headersOf(server);

test("server security headers are repeated in every location that sets its own headers", () => {
  assert.deepEqual(Object.keys(SECURITY_HEADERS).sort(), [
    "permissions-policy", "referrer-policy", "strict-transport-security", "x-content-type-options", "x-frame-options",
  ]);
  for (const d of locations) {
    const headers = headersOf(d.block);
    if (!Object.keys(headers).length) continue;
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      assert.deepEqual(headers[name], value, `${locationKey(d)} : ${name}`);
    }
  }
});

test("existing cache rules are kept", () => {
  assert.deepEqual(headersOf(location("= /index.html"))["cache-control"], ["no-cache", "always"]);
  assert.deepEqual(headersOf(location("^~ /assets/"))["cache-control"], ["public, max-age=31536000, immutable"]);
  const staticFiles = locations.find((d) => d.args[0] === "~*" && d.args[1].startsWith("\\."));
  assert.deepEqual(headersOf(staticFiles.block)["cache-control"], ["public, max-age=604800"]);
});

/* ── SSI : en-tête de la page pour tous les visiteurs ─────────────────────── */
test("SSI is enabled only for index.html, silently, without 304 on the file", () => {
  const ssiLocations = locations.filter((d) => directive(d.block, "ssi")).map(locationKey);
  assert.deepEqual(ssiLocations, ["= /index.html"]);
  assert.equal(directives(server, "ssi").length, 0);
  assert.equal(directives(parsed, "ssi").length, 0);
  const index = location("= /index.html");
  assert.deepEqual(directive(index, "ssi").args, ["on"]);
  assert.deepEqual(directive(index, "ssi_silent_errors").args, ["on"]);
  assert.deepEqual(directive(index, "etag").args, ["off"]);
  assert.deepEqual(directive(index, "if_modified_since").args, ["off"]);
  assert.equal(directive(index, "internal"), undefined, "le service worker télécharge /index.html");
});

test("/ and known routes go to index.html (SSI), unknown routes to index.html with 404", () => {
  const home = location("= /");
  assert.deepEqual(directive(home, "if").args, ["($link_preview_bot)"]);
  assert.deepEqual(directive(directive(home, "if").block, "rewrite").args, ["^", "/__link_preview", "last"]);
  assert.deepEqual(directive(home, "rewrite").args, ["^", "/index.html", "last"]);

  const spa = location("@spa");
  assert.deepEqual(directive(spa, "error_page").args, ["404", "/index.html"]);
  const ifs = directives(spa, "if");
  // Route inconnue : 404 AVANT l'aiguillage des robots (même statut pour tous).
  assert.deepEqual(ifs.map((d) => d.args.join(" ")), ["($spa_route = 0)", "($link_preview_bot)"]);
  assert.deepEqual(directive(ifs[0].block, "return").args, ["404"]);
  assert.deepEqual(directive(ifs[1].block, "rewrite").args, ["^", "/__link_preview", "last"]);
  assert.deepEqual(directive(spa, "rewrite").args, ["^", "/index.html", "last"]);
  assert.deepEqual(directive(location("/"), "try_files").args, ["$uri", "$uri/", "@spa"]);
});

test("the head subrequest proxies to the backend with the browser URL and always falls back to the stub", () => {
  const head = location("= /__seo_head");
  assert.ok(directive(head, "internal"));
  assert.deepEqual(directive(head, "resolver").args, ["127.0.0.11", "valid=30s", "ipv6=off"]);
  // Variable dans proxy_pass : nginx démarre même sans backend joignable.
  assert.deepEqual(directive(head, "set").args, ["$seo_head_upstream", "backend:5000"]);
  assert.deepEqual(directive(head, "proxy_pass").args, ["http://$seo_head_upstream/api/link-preview/head"]);
  const sent = Object.fromEntries(directives(head, "proxy_set_header").map((d) => [d.args[0], d.args[1]]));
  assert.equal(sent["X-Original-URI"], "$request_uri");
  assert.equal(sent.Host, "$host");
  assert.equal(sent["Accept-Encoding"], undefined);
  assert.deepEqual(directive(head, "proxy_pass_request_headers").args, ["off"]);
  for (const name of ["proxy_connect_timeout", "proxy_send_timeout", "proxy_read_timeout", "resolver_timeout"]) {
    const seconds = Number.parseFloat(directive(head, name).args[0]);
    assert.ok(seconds > 0 && seconds <= 2, `${name} court`);
  }
  assert.deepEqual(directive(head, "proxy_intercept_errors").args, ["on"]);
  const errorPage = directive(head, "error_page").args;
  assert.deepEqual(errorPage.slice(-2), ["=", "@seo_head_fallback"]);
  const codes = errorPage.slice(0, -2).map(Number);
  for (const code of [301, 302, 400, 401, 403, 404, 405, 408, 413, 414, 429, 500, 501, 502, 503, 504]) {
    assert.ok(codes.includes(code), `code ${code} -> bloc par défaut`);
  }
  for (const code of codes) assert.ok(code >= 300 && code <= 599, `code ${code}`);
  // Réponse vide : SSI écrit le bloc « stub » au lieu d'une page d'erreur.
  assert.deepEqual(location("@seo_head_fallback"), [{ name: "return", args: ["204"] }]);
});

test("the bot document keeps its fallback to index.html", () => {
  const preview = location("= /__link_preview");
  assert.ok(directive(preview, "internal"));
  assert.deepEqual(directive(preview, "proxy_pass").args, ["http://$link_preview_upstream/api/link-preview"]);
  assert.deepEqual(directive(preview, "error_page").args, ["400", "403", "404", "429", "500", "502", "503", "504", "=", "/index.html"]);
});

test("the public WhatsApp webhook proxies its raw body to the backend", () => {
  const webhook = location("= /webhooks/whatsapp");
  assert.deepEqual(directive(webhook, "set").args, ["$whatsapp_upstream", "backend:5000"]);
  assert.deepEqual(directive(webhook, "proxy_pass").args, ["http://$whatsapp_upstream$request_uri"]);
  assert.deepEqual(directive(webhook, "proxy_pass_request_body").args, ["on"]);
  assert.equal(directive(webhook, "proxy_intercept_errors"), undefined);
  assert.equal(isKnownRoute("/webhooks/whatsapp"), false, "webhook bypasses SPA fallback");
});

test("llms.txt and llms-full.txt are proxied to the backend, 503 with Retry-After when it is unavailable", () => {
  for (const [path, upstream] of [["= /llms.txt", "/api/seo/llms.txt"], ["= /llms-full.txt", "/api/seo/llms-full.txt"]]) {
    const block = location(path);
    assert.equal(directive(block, "internal"), undefined);
    assert.deepEqual(directive(block, "resolver").args[0], "127.0.0.11");
    const variable = directive(block, "set").args[0];
    assert.deepEqual(directive(block, "set").args, [variable, "backend:5000"]);
    assert.deepEqual(directive(block, "proxy_pass").args, [`http://${variable}${upstream}`]);
    assert.deepEqual(directive(block, "proxy_intercept_errors").args, ["on"]);
    const errorPage = directive(block, "error_page").args;
    assert.deepEqual(errorPage.slice(-2), ["=", "@seo_text_unavailable"]);
    for (const code of ["404", "429", "500", "502", "503", "504"]) assert.ok(errorPage.includes(code), `${path} ${code}`);
    // Pas d'add_header local : les en-têtes de sécurité du serveur s'appliquent.
    assert.equal(directives(block, "add_header").length, 0);
  }
  const unavailable = location("@seo_text_unavailable");
  assert.deepEqual(headersOf(unavailable)["retry-after"], ["600", "always"]);
  assert.deepEqual(headersOf(unavailable)["cache-control"], ["no-store", "always"]);
  assert.equal(directive(unavailable, "return").args[0], "503");
});

test("old addresses are real 301 redirects", () => {
  assert.deepEqual(directive(location("~* ^/faq/?$"), "return").args, ["301", "/"]);
  assert.deepEqual(directive(location("~* ^/conditions/?$"), "return").args, ["301", "/cgu"]);
  // Redirection relative (TLS terminé par le proxy du VPS).
  assert.deepEqual(directive(server, "absolute_redirect").args, ["off"]);
  // Les deux routes existent toujours dans App.jsx (redirection côté React).
  assert.ok(appRoutes.includes("/faq") && appRoutes.includes("/conditions"));
});

test("every backend proxy uses a variable and the Docker resolver", () => {
  for (const d of locations) {
    const pass = directive(d.block, "proxy_pass");
    if (!pass) continue;
    assert.match(pass.args[0], /^http:\/\/\$[a-z_]+(?:\/|\$request_uri$)/, locationKey(d));
    assert.deepEqual(directive(d.block, "resolver").args[0], "127.0.0.11", locationKey(d));
  }
});

/* ── Robots sans JavaScript ───────────────────────────────────────────────── */
const botMap = parsed.find((d) => d.name === "map" && d.args.join(" ") === "$http_user_agent $link_preview_bot")?.block ?? [];
const botPatterns = botMap.filter((d) => d.name !== "default").map((d) => {
  assert.ok(d.name.startsWith("~*"), "regex sans casse");
  assert.deepEqual(d.args, ["1"]);
  return new RegExp(d.name.slice(2), "i");
});
const isLinkPreviewBot = (userAgent) => botPatterns.some((regex) => regex.test(userAgent));
const botTokens = botMap.filter((d) => d.name !== "default").flatMap((d) => d.name.slice(2).replace(/^\(|\)$/g, "").split("|"));

test("the bot map lists exactly the expected user-agent tokens", () => {
  assert.deepEqual(directive(botMap, "default").args, ["0"]);
  const expected = [
    // Aperçus de liens (existants)
    "facebookexternalhit", "facebot", "whatsapp", "twitterbot", "linkedinbot", "slackbot", "telegrambot", "discordbot",
    "pinterest", "skypeuripreview", "microsoftpreview", "vkshare", "redditbot", "viber", "snapchat", "embedly",
    "quora link preview", "tumblr", "bitlybot", "google-pagerenderer", "iframely", "mastodon", "xing-contenttabreceiver",
    // Moteurs de recherche et assistants IA
    "bingbot", "msnbot", "bingpreview", "duckduckbot", "duckassistbot", "oai-searchbot", "gptbot", "chatgpt-user",
    "claudebot", "claude-user", "claude-searchbot", "anthropic-ai", "perplexitybot", "perplexity-user",
    "meta-webindexer", "meta-externalagent", "meta-externalfetcher", "mistralai-user", "mistralai-index", "ccbot",
    "amazonbot", "amzn-searchbot", "amzn-user", "youbot", "applebot", "yandexbot", "qwantbot", "seznambot",
    "petalbot", "cohere-ai", "diffbot", "timpibot",
  ];
  assert.deepEqual([...botTokens].sort(), [...expected].sort());
  for (const token of botTokens) assert.match(token, /^[a-z0-9 -]+$/, "sous-chaîne simple en minuscules");
});

test("link preview robots, search engines and AI crawlers are detected", () => {
  assert.ok(botPatterns.length > 0);
  for (const userAgent of [
    "WhatsApp/2.24.1.10 A",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "facebookexternalhit/1.1 Facebot Twitterbot/1.0",
    "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
    "TelegramBot (like TwitterBot)",
    "Twitterbot/1.0",
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
    "Mozilla/5.0 (Windows NT 6.1; WOW64) SkypeUriPreview Preview/0.5",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/131.0.6778.69 Safari/537.36",
    "msnbot/2.0b (+http://search.msn.com/msnbot.htm)",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) BingPreview/1.0b",
    "DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)",
    "DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.3; +https://openai.com/gptbot",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +Claude-SearchBot@anthropic.com)",
    "anthropic-ai",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
    "meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
    "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
    "meta-externalfetcher/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-Index/1.0; +https://docs.mistral.ai/robots)",
    "CCBot/2.0 (https://commoncrawl.org/faq/)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot) Chrome/119.0.6045.214 Safari/537.36",
    "Mozilla/5.0 (compatible; Amzn-SearchBot/0.1) AppleWebKit/537.36 (KHTML, like Gecko)",
    "Mozilla/5.0 (compatible; Amzn-User/0.1) AppleWebKit/537.36 (KHTML, like Gecko)",
    "Mozilla/5.0 (compatible; YouBot/1.0; +http://about.you.com/youbot/)",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
    "Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)",
    "Mozilla/5.0 (compatible; Qwantbot/1.0; +https://help.qwant.com/bot/)",
    "Mozilla/5.0 (compatible; SeznamBot/4.0; +https://o-seznam.cz/napoveda/vyhledavani/en/seznambot-crawler/)",
    "Mozilla/5.0 (Linux; Android 7.0;) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; PetalBot;+https://webmaster.petalsearch.com/site/petalbot)",
    "cohere-ai",
    "Mozilla/5.0 (compatible; Diffbot/0.1; +http://www.diffbot.com)",
    "Timpibot/0.8 (+http://www.timpi.io)",
  ]) assert.ok(isLinkPreviewBot(userAgent), userAgent);
});

test("browsers and Google's rendering crawlers keep the normal page", () => {
  for (const userAgent of [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
    // Robots de Google : exécutent le JavaScript, reçoivent l'application.
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.204 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0.6778.204 Safari/537.36",
    "Googlebot-Image/1.0",
    "Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)",
    "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.204 Mobile Safari/537.36 (compatible; Google-InspectionTool/1.0;)",
    "Mozilla/5.0 (X11; Linux x86_64; Storebot-Google/1.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.204 Safari/537.36",
    "GoogleOther",
    "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.204 Mobile Safari/537.36 (compatible; GoogleOther)",
    "GoogleOther-Image/1.0",
  ]) assert.ok(!isLinkPreviewBot(userAgent), userAgent);
});

/* ── index.html : bloc par défaut et include SSI ─────────────────────────── */
const SSI_BLOCK_START = '<!--# block name="seo_default" -->';
const SSI_BLOCK_END = "<!--# endblock -->";
const SSI_INCLUDE = '<!--# include virtual="/__seo_head" stub="seo_default" -->';
const count = (text, part) => text.split(part).length - 1;

// Contenu du bloc « seo_default » (les tests ci-dessous vérifient sa forme).
const stub = indexHtml.slice(indexHtml.indexOf(SSI_BLOCK_START) + SSI_BLOCK_START.length, indexHtml.indexOf(SSI_BLOCK_END));

test("index.html defines the seo_default block before the SSI include, inside <head>", () => {
  assert.equal(count(indexHtml, SSI_BLOCK_START), 1, "début du bloc");
  assert.equal(count(indexHtml, SSI_BLOCK_END), 1, "fin du bloc");
  assert.equal(count(indexHtml, SSI_INCLUDE), 1, "include");
  assert.equal(count(indexHtml, "<!--#"), 3, "aucune autre commande SSI");
  const start = indexHtml.indexOf(SSI_BLOCK_START);
  const end = indexHtml.indexOf(SSI_BLOCK_END);
  const include = indexHtml.indexOf(SSI_INCLUDE);
  // Le bloc doit être défini avant l'include qui l'utilise, le tout dans <head>.
  assert.ok(indexHtml.indexOf("<head>") < start && start < end && end < include && include < indexHtml.indexOf("</head>"), "ordre");
  // <meta charset> avant tout contenu inséré (lu dans les 1024 premiers octets).
  assert.ok(indexHtml.indexOf('<meta charset="UTF-8" />') < start);
  // L'include vise la location interne de nginx.conf.
  assert.ok(location("= /__seo_head"));
  // Valeurs dans le bloc : uniquement l'en-tête de page (jamais de script de l'application).
  assert.doesNotMatch(stub, /<script(?![^>]*type="application\/ld\+json")/);
  assert.doesNotMatch(stub, /<link /);
  // Hors du bloc : aucune balise gérée page par page (sinon doublon avec l'en-tête du backend).
  const outside = indexHtml.replace(stub, "");
  assert.doesNotMatch(outside, /<title>|name="description"|property="og:|name="twitter:|rel="canonical"|name="robots"|application\/ld\+json/);
});

test("the seo_default block holds today's default tags, once each", () => {
  const tags = [...stub.matchAll(/<meta (name|property)="([^"]+)" content="([^"]*)" \/>/g)].map(([, , key, value]) => [key, value]);
  const keys = tags.map(([key]) => key);
  assert.equal(new Set(keys).size, keys.length, "pas de doublon");
  const values = Object.fromEntries(tags);
  const title = "9antra.tn | Formations, Stages et Encadrement PFE";
  const description = "9antra.tn : formations pratiques, offres de stage et de PFE, et accompagnement personnalisé pour réussir votre projet de fin d’études.";
  assert.equal(count(stub, "<title>"), 1);
  assert.ok(stub.includes(`<title>${title}</title>`));
  assert.deepEqual(values, {
    description,
    "og:type": "website",
    "og:site_name": "9antra.tn",
    "og:title": title,
    "og:description": description,
    "og:locale": "fr_FR",
    "og:image": "https://9antra.tn/og-default.png",
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:image:alt": "Logo The Bridge et 9antra.tn : formations, stages et encadrement PFE",
    "twitter:card": "summary_large_image",
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image": "https://9antra.tn/og-default.png",
  });
  // Servi pour toutes les adresses : ni URL canonique ni og:url par défaut.
  assert.doesNotMatch(stub, /canonical|og:url|name="robots"/);
  assert.doesNotMatch(stub, /TheBridgeFlow|BeeCoders|Qantra/i);
});

const jsonLdMatch = stub.match(/<script type="application\/ld\+json" data-seo-jsonld-default>([\s\S]*?)<\/script>/);
const stubJsonLd = JSON.parse(jsonLdMatch?.[1] ?? "null");

test("the seo_default block holds the site-wide Organization JSON-LD", () => {
  assert.ok(stubJsonLd, "JSON-LD valide");
  assert.equal(count(stub, "application/ld+json"), 1);
  // Pas de data-path : jamais retiré par useDocumentMeta (commun à tout le site).
  assert.doesNotMatch(jsonLdMatch[0], /data-path/);
  assert.equal(stubJsonLd["@context"], "https://schema.org");
  assert.equal(stubJsonLd["@graph"].length, 1);
  const organization = stubJsonLd["@graph"][0];
  assert.equal(organization["@type"], "EducationalOrganization");
  assert.equal(organization["@id"], "https://9antra.tn/#organization");
  assert.equal(organization.name, "9antra.tn");
  assert.deepEqual(organization.alternateName, ["9antra", "9antra.tn — The Bridge"]);
  assert.equal(organization.url, "https://9antra.tn/");
  assert.equal(organization.logo.url, "https://9antra.tn/pwa-512x512.png");
  assert.equal(organization.image, "https://9antra.tn/og-default.png");
  assert.equal(organization.email, "contact@9antra.tn");
  assert.equal(organization.telephone, "+216 58 840 064");
  assert.equal(organization.sameAs.length, 4);
  assert.equal(organization.location.length, 3);
  for (const key of ["foundingDate", "legalName", "taxID", "vatID", "aggregateRating", "review"]) {
    assert.equal(organization[key], undefined, `${key} : donnée inexistante`);
  }
  // Un « </script> » dans le JSON fermerait le bloc trop tôt.
  assert.doesNotMatch(jsonLdMatch[1], /<\//);
});

test("the Organization JSON-LD uses the site's own texts and footer data", () => {
  const fr = JSON.parse(read("../src/i18n/locales/fr.json"));
  const organization = stubJsonLd["@graph"][0];
  assert.equal(organization.description, fr.landing.footerTagline);
  const footer = read("../src/components/common/SiteFooter.jsx");
  for (const url of organization.sameAs) assert.ok(footer.includes(`href="${url}"`), url);
  for (const place of organization.location) assert.ok(footer.includes(place.hasMap), place.hasMap);
  const legal = read("../src/pages/legal/LegalNotice.jsx") + JSON.stringify(fr.mentionsLegales ?? {});
  assert.ok(legal.includes("Lac 1, Tunis"));
});

// Même organisation que celle du backend (rendu SEO serveur) quand les deux
// dépôts sont côte à côte ; le front est aussi testé seul (CI).
const backendStructuredData = new URL("../../thebridgeflow-back/utils/structuredData.js", import.meta.url);
test("the Organization JSON-LD is identical to the backend one", { skip: !existsSync(backendStructuredData) && "dépôt backend absent" }, async () => {
  const { organizationNode } = await import(backendStructuredData.href);
  assert.deepEqual(stubJsonLd["@graph"][0], organizationNode("https://9antra.tn"));
});

test("a <noscript> summary describes the site with links and contact details", () => {
  const fr = JSON.parse(read("../src/i18n/locales/fr.json"));
  const noscript = indexHtml.match(/<body>[\s\S]*<noscript>([\s\S]*?)<\/noscript>[\s\S]*<\/body>/)?.[1] ?? "";
  assert.ok(noscript, "bloc <noscript> dans <body>");
  assert.ok(noscript.includes(fr.landing.footerTagline));
  for (const href of ["/formations", "/offers", "/pack-pfe", "/summer-camp", "/events", "/blog", "/about", "/contact"]) {
    assert.ok(noscript.includes(`href="${href}"`), href);
    assert.ok(isKnownRoute(href), `${href} : route connue`);
  }
  assert.ok(noscript.includes('href="tel:+21658840064"'));
  assert.ok(noscript.includes('href="mailto:contact@9antra.tn"'));
  assert.doesNotMatch(noscript, /<!--#/);
});

/* ── Fichiers publics : robots.txt et clé IndexNow ────────────────────────── */
test("robots.txt keeps the single * group, its disallows and the sitemap", () => {
  const robots = read("../public/robots.txt");
  const rules = robots.split(/\r?\n/).map((line) => line.replace(/#.*/, "").trim()).filter(Boolean);
  assert.deepEqual(rules, [
    "User-agent: *",
    "Disallow: /dashboard/",
    "Disallow: /reset-password/",
    "Disallow: /newsletter/unsubscribe/",
    "Disallow: /preview/",
    "Sitemap: https://9antra.tn/sitemap.xml",
  ]);
  assert.match(robots, /^#.*\/llms\.txt/m);
});

test("the IndexNow key file contains exactly the key", () => {
  const key = "f6cd95100ef60ee0188fe803f245138e";
  assert.equal(read(`../public/${key}.txt`), key);
});
