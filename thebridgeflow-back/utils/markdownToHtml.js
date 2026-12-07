/* Markdown des actualités (contenu, conclusion, réponses de FAQ) → HTML sûr
   pour le document servi aux robots. Sous-ensemble utile de GFM, comme
   react-markdown + remark-gfm côté front : titres (# → h2), paragraphes,
   listes, citations, blocs de code, tableaux, gras, italique, barré, code,
   liens et images. Tout le texte est échappé ; le HTML brut n'est jamais
   interprété (rehype-sanitize côté front). Liens : http(s), mailto, tel ou
   chemin du site, avec rel="nofollow noopener noreferrer" comme sur la page.
   Fonction PURE, testée dans tests/markdownToHtml.test.js. */
import { escapeHtml } from "./seoText.js";

const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

function resolveUrl(raw, siteUrl, { image = false } = {}) {
  const url = String(raw ?? "").trim();
  if (!url) return "";
  const base = String(siteUrl || "").replace(/\/+$/, "");
  if (/^\/(?![\\/])/.test(url)) return `${base}${url}`;
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) return "";
    if (image) return parsed.protocol === "https:" ? url : "";
    return LINK_PROTOCOLS.has(parsed.protocol) ? url : "";
  } catch {
    return "";
  }
}

// Adresse d'un lien ou d'une image : parenthèses équilibrées sur un niveau acceptées.
const LINK_TARGET = "\\(\\s*<?((?:[^()\\s>]|\\([^()\\s]*\\))+)>?(?:\\s+\"[^\"]*\")?\\s*\\)";

// Ordre des alternatives : code, image, lien, lien <…>, gras, barré, italique, URL nue.
const INLINE = new RegExp([
  "(`+)([^`]|[^`][\\s\\S]*?[^`])\\1(?!`)",
  `!\\[([^\\]]*)\\]${LINK_TARGET}`,
  `\\[([^\\]]+)\\]${LINK_TARGET}`,
  "<((?:https?:\\/\\/|mailto:)[^>\\s]+)>",
  "\\*\\*(?=\\S)([\\s\\S]*?\\S)\\*\\*|(?<![\\w])__(?=\\S)([\\s\\S]*?\\S)__(?![\\w])",
  "~~(?=\\S)([\\s\\S]*?\\S)~~",
  "\\*(?=[^\\s*])([\\s\\S]*?[^\\s*])\\*|(?<![\\w])_(?=[^\\s_])([\\s\\S]*?[^\\s_])_(?![\\w])",
  "(https?:\\/\\/[^\\s<]*[^\\s<.,;:!?)\\]'\"])",
].join("|"), "g");

function renderInline(text, options) {
  const source = String(text ?? "");
  let html = "";
  let last = 0;
  // Expression propre à chaque appel : le rendu est récursif (texte d'un lien, gras…).
  const pattern = new RegExp(INLINE.source, "g");
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    html += escapeHtml(source.slice(last, match.index));
    last = pattern.lastIndex;
    const [, , code, imageAlt, imageUrl, linkText, linkUrl, autoLink, strong1, strong2, strike, em1, em2, bareUrl] = match;
    if (code !== undefined) {
      html += `<code>${escapeHtml(code.replace(/^ (.*) $/s, "$1"))}</code>`;
    } else if (imageUrl !== undefined) {
      const src = resolveUrl(imageUrl, options.siteUrl, { image: true });
      html += src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(imageAlt)}" loading="lazy">` : escapeHtml(imageAlt);
    } else if (linkUrl !== undefined) {
      const href = resolveUrl(linkUrl, options.siteUrl);
      const inner = renderInline(linkText, options);
      html += href ? `<a href="${escapeHtml(href)}" rel="nofollow noopener noreferrer">${inner}</a>` : inner;
    } else if (autoLink !== undefined || bareUrl !== undefined) {
      const url = autoLink ?? bareUrl;
      const href = resolveUrl(url, options.siteUrl);
      html += href ? `<a href="${escapeHtml(href)}" rel="nofollow noopener noreferrer">${escapeHtml(url)}</a>` : escapeHtml(url);
    } else if (strong1 !== undefined || strong2 !== undefined) {
      html += `<strong>${renderInline(strong1 ?? strong2, options)}</strong>`;
    } else if (strike !== undefined) {
      html += `<del>${renderInline(strike, options)}</del>`;
    } else {
      html += `<em>${renderInline(em1 ?? em2, options)}</em>`;
    }
    // Garde-fou : jamais de boucle infinie sur une correspondance vide.
    if (match[0] === "") pattern.lastIndex += 1;
  }
  return html + escapeHtml(source.slice(last));
}

// Ligne de séparation d'un tableau GFM : | --- | :---: |
const TABLE_SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const splitRow = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const EMPTY_HEADING = /^ {0,3}(#{1,6})[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}>[ \t]?(.*)$/;
const LIST_ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;

function headingTag(level) {
  // Un seul h1 par page (le titre de l'article) : # devient h2, comme sur le site.
  return `h${Math.min(6, Math.max(2, level))}`;
}

function renderBlocks(lines, options, depth) {
  const out = [];
  let paragraph = [];
  const flush = () => {
    if (paragraph.length) out.push(`<p>${renderInline(paragraph.join("\n").trim(), options)}</p>`);
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) { flush(); continue; }

    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const code = [];
      const closing = new RegExp(`^ {0,3}${fence[1][0] === "`" ? "`" : "~"}{${fence[1].length},}[ \\t]*$`);
      for (i += 1; i < lines.length && !closing.test(lines[i]); i += 1) code.push(lines[i]);
      out.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }

    const heading = HEADING.exec(line) || EMPTY_HEADING.exec(line);
    if (heading) {
      flush();
      const tag = headingTag(heading[1].length);
      out.push(`<${tag}>${renderInline(heading[2] || "", options)}</${tag}>`);
      continue;
    }

    // Titre souligné (=== ou ---) sous un paragraphe.
    if (paragraph.length && SETEXT.test(line)) {
      // === donne un h1 et --- un h2 : les deux deviennent h2 (un seul h1 par page).
      out.push(`<h2>${renderInline(paragraph.join(" ").trim(), options)}</h2>`);
      paragraph = [];
      continue;
    }

    if (RULE.test(line)) { flush(); out.push("<hr>"); continue; }

    if (QUOTE.test(line) && depth < 3) {
      flush();
      const inner = [];
      for (; i < lines.length && QUOTE.test(lines[i]); i += 1) inner.push(QUOTE.exec(lines[i])[1]);
      i -= 1;
      out.push(`<blockquote>${renderBlocks(inner, options, depth + 1)}</blockquote>`);
      continue;
    }

    const item = LIST_ITEM.exec(line);
    if (item) {
      flush();
      const ordered = /^\d/.test(item[2]);
      const start = ordered ? Number.parseInt(item[2], 10) : 1;
      const items = [];
      for (; i < lines.length; i += 1) {
        const current = LIST_ITEM.exec(lines[i]);
        // Une liste numérotée qui suit une liste à puces (ou l'inverse) est une autre liste.
        if (current && /^\d/.test(current[2]) !== ordered) break;
        if (current) { items.push(current[3]); continue; }
        // Suite d'un élément (ligne indentée) ; une ligne vide termine la liste
        // sauf si l'élément suivant reprend juste après.
        if (lines[i].trim() && /^[ \t]+\S/.test(lines[i]) && items.length) { items[items.length - 1] += `\n${lines[i].trim()}`; continue; }
        if (!lines[i].trim() && LIST_ITEM.test(lines[i + 1] || "")) continue;
        break;
      }
      i -= 1;
      const tag = ordered ? "ol" : "ul";
      const startAttr = ordered && start !== 1 ? ` start="${start}"` : "";
      out.push(`<${tag}${startAttr}>${items.map((text) => `<li>${renderInline(text.trim(), options)}</li>`).join("")}</${tag}>`);
      continue;
    }

    if (line.includes("|") && TABLE_SEPARATOR.test(lines[i + 1] || "") && !paragraph.length) {
      const header = splitRow(line);
      const rows = [];
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes("|"); i += 1) rows.push(splitRow(lines[i]));
      i -= 1;
      const cells = (row, tag) => row.map((cell) => `<${tag}>${renderInline(cell, options)}</${tag}>`).join("");
      out.push(`<table><thead><tr>${cells(header, "th")}</tr></thead><tbody>${rows.map((row) => `<tr>${cells(row, "td")}</tr>`).join("")}</tbody></table>`);
      continue;
    }

    paragraph.push(line);
  }
  flush();
  return out.join("\n");
}

export function markdownToHtml(markdown, { siteUrl = "" } = {}) {
  const text = String(markdown ?? "").replace(/\r\n?/g, "\n");
  if (!text.trim()) return "";
  return renderBlocks(text.split("\n"), { siteUrl }, 0);
}
