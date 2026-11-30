import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// La map $spa_route de nginx.conf doit suivre les routes de src/App.jsx :
// une route oubliée répondrait 404 aux robots alors que la page existe.
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const conf = read("./nginx.conf");
const app = read("../src/App.jsx");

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
    "/ceremonie/archives/2025/extra",
    "/dashboard",
    "/dashboard/other",
    "/api/formations",
  ]) {
    assert.equal(isKnownRoute(path), false, path);
  }
});

// Robots d'aperçu de liens : reçoivent les balises de la page via le backend ;
// navigateurs et moteurs de recherche gardent l'application normale.
const botSource = conf.match(/map \$http_user_agent \$link_preview_bot \{[\s\S]*?"~\*\(([^"]+)\)" 1;/)?.[1] ?? "";
const isLinkPreviewBot = (userAgent) => new RegExp(`(${botSource})`, "i").test(userAgent);

test("link preview robots are detected, browsers and search engines are not", () => {
  assert.ok(botSource.length > 0);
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
  ]) assert.ok(isLinkPreviewBot(userAgent), userAgent);
  for (const userAgent of [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  ]) assert.ok(!isLinkPreviewBot(userAgent), userAgent);
});
