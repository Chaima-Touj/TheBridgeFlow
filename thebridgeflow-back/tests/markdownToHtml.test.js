import test from "node:test";
import assert from "node:assert/strict";
import { markdownToHtml } from "../utils/markdownToHtml.js";

const md = (text) => markdownToHtml(text, { siteUrl: "https://9antra.tn" });

test("blocks: headings (single h1 kept for the page), paragraphs, lists, quotes, code, tables, rules", () => {
  assert.equal(md("# Titre\n\n## 1. Choisir un sujet\n\nUn"), "<h2>Titre</h2>\n<h2>1. Choisir un sujet</h2>\n<p>Un</p>");
  assert.equal(md("### Sous-titre ###"), "<h3>Sous-titre</h3>");
  assert.equal(md("a\n---\nFin"), "<h2>a</h2>\n<p>Fin</p>");
  assert.equal(md("- un\n- deux **gras**\n  suite\n- trois\n\n1. a\n2. b"), "<ul><li>un</li><li>deux <strong>gras</strong>\nsuite</li><li>trois</li></ul>\n<ol><li>a</li><li>b</li></ol>");
  assert.equal(md("3. trois\n4. quatre"), `<ol start="3"><li>trois</li><li>quatre</li></ol>`);
  assert.equal(md("> citation\n> suite"), "<blockquote><p>citation\nsuite</p></blockquote>");
  assert.equal(md("```js\nconst a = '<b>';\n```"), "<pre><code>const a = &#39;&lt;b&gt;&#39;;</code></pre>");
  assert.equal(md("| A | B |\n|---|:-:|\n| 1 | 2 |"), "<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>");
  assert.equal(md("***"), "<hr>");
  assert.equal(md(""), "");
  assert.equal(md(null), "");
  assert.equal(md("a\r\nb"), "<p>a\nb</p>");
});

test("inline: emphasis, code, links, images, bare URLs", () => {
  assert.equal(md("Un **PFE** *vraiment* ~~non~~ `a<b`"), "<p>Un <strong>PFE</strong> <em>vraiment</em> <del>non</del> <code>a&lt;b</code></p>");
  assert.equal(md("snake_case_name ok"), "<p>snake_case_name ok</p>");
  assert.equal(md("[lien](https://9antra.tn/pack-pfe)"), `<p><a href="https://9antra.tn/pack-pfe" rel="nofollow noopener noreferrer">lien</a></p>`);
  assert.equal(md("[relatif](/formations)"), `<p><a href="https://9antra.tn/formations" rel="nofollow noopener noreferrer">relatif</a></p>`);
  assert.equal(md("Voir https://example.com/x."), `<p>Voir <a href="https://example.com/x" rel="nofollow noopener noreferrer">https://example.com/x</a>.</p>`);
  assert.equal(md("![img](https://x.y/a.png)"), `<p><img src="https://x.y/a.png" alt="img" loading="lazy"></p>`);
  assert.equal(md("[mail](mailto:contact@9antra.tn)"), `<p><a href="mailto:contact@9antra.tn" rel="nofollow noopener noreferrer">mail</a></p>`);
});

test("safety: raw HTML is text, dangerous links and insecure images are dropped", () => {
  assert.equal(md("et <script>alert(1)</script>"), "<p>et &lt;script&gt;alert(1)&lt;/script&gt;</p>");
  assert.equal(md("[mauvais](javascript:alert(1))"), "<p>mauvais</p>");
  assert.equal(md("[x](data:text/html;base64,PGgxPg==)"), "<p>x</p>");
  assert.equal(md("[x](//evil.example)"), "<p>x</p>");
  assert.equal(md("![bad](http://x.y/b.png)"), "<p>bad</p>");
  assert.equal(md(`[a"b](https://x.y/"onmouseover="x)`), `<p><a href="https://x.y/&quot;onmouseover=&quot;x" rel="nofollow noopener noreferrer">a&quot;b</a></p>`);
  assert.doesNotMatch(md("<img src=x onerror=alert(1)>"), /<img/);
});

test("pathological input stays fast (no catastrophic backtracking)", () => {
  const inputs = [
    "*a".repeat(5000),
    "**".repeat(5000),
    "_a ".repeat(5000),
    "[".repeat(5000) + "](",
    "`".repeat(3000),
    "~~a".repeat(5000),
    `${"- item\n".repeat(2000)}`,
    `${"> ".repeat(2000)}x`,
    "https://x".repeat(2000),
  ];
  for (const input of inputs) {
    const start = process.hrtime.bigint();
    markdownToHtml(input);
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    assert.ok(ms < 1500, `${input.slice(0, 12)}… took ${ms} ms`);
  }
});
