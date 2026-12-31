"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => ShionWriterPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian4 = require("obsidian");

// src/code-languages.ts
var LANGUAGE_ALIASES = {
  "c++": "cpp",
  cxx: "cpp",
  "h++": "cpp",
  hxx: "cpp",
  cc: "cpp",
  "c#": "csharp",
  cs: "csharp",
  "f#": "fsharp",
  fs: "fsharp",
  asm: "nasm",
  assembly: "nasm"
};
function isPrismClassLanguage(raw) {
  return /^[\w-]+$/.test(raw);
}
function normalizeCodeLanguage(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  const mapped = LANGUAGE_ALIASES[trimmed.toLowerCase()];
  if (mapped) return mapped;
  return trimmed;
}
function normalizeCodeBlockLanguages(root) {
  if (typeof root.querySelectorAll !== "function") return [];
  const changed = [];
  const codes = root.querySelectorAll('code[class*="language-"]');
  codes.forEach((code) => {
    let changedThis = false;
    const classes = Array.from(code.classList);
    for (const cls of classes) {
      if (!cls.startsWith("language-")) continue;
      const raw = cls.slice("language-".length);
      if (!raw) continue;
      const target = normalizeCodeLanguage(raw);
      if (target.toLowerCase() === raw.toLowerCase() && isPrismClassLanguage(raw)) {
        continue;
      }
      code.classList.remove(cls);
      code.classList.add(`language-${target}`);
      changedThis = true;
    }
    if (!changedThis) return;
    code.classList.remove("language-none");
    if (code.classList.contains("is-loaded")) {
      code.classList.remove("is-loaded");
    }
    changed.push(code);
  });
  return changed;
}

// src/fonts.ts
var SHION_FONT_URL = "https://fontsapi.zeoseven.com/292/main/result.css";
var ABSOLUTE_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;
function inlineFontCss(css, baseUrl = SHION_FONT_URL) {
  let base;
  try {
    base = new URL(baseUrl);
  } catch {
    return css;
  }
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, _quote, rawUrl) => {
    const url = rawUrl.trim();
    if (!url || ABSOLUTE_URL.test(url)) return match;
    try {
      return `url("${new URL(url, base).href}")`;
    } catch {
      return match;
    }
  });
}

// src/reading.ts
var import_obsidian2 = require("obsidian");

// src/parser.ts
var OPEN_BLOCK = /\{%-?\s*(note|details|tabs|blockquote)\b([^\n]*?)-?%\}/g;
var CLOSE_BLOCK = /\{%-?\s*end(note|details|tabs|blockquote)\s*-?%\}/g;
var INLINE_TAG = /\{%-?\s*(image|linkCard|postLinkCard)\b([^\n]*?)-?%\}/g;
function maskCode(text) {
  const lines = text.split("\n");
  let fence = null;
  const maskedLines = lines.map((line) => {
    if (fence) {
      const close = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) {
        fence = null;
      }
      return " ".repeat(line.length);
    }
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (open) {
      fence = { char: open[1][0], len: open[1].length };
      return " ".repeat(line.length);
    }
    return line;
  });
  return maskInlineCode(maskedLines.join("\n"));
}
function maskInlineCode(text) {
  const arr = text.split("");
  let i = 0;
  while (i < arr.length) {
    if (arr[i] !== "`" || i > 0 && arr[i - 1] === "\\") {
      i++;
      continue;
    }
    let run = 0;
    while (arr[i + run] === "`") run++;
    let j = i + run;
    let close = -1;
    while (j < arr.length) {
      if (arr[j] === "`") {
        let m = 0;
        while (arr[j + m] === "`") m++;
        if (m === run) {
          close = j;
          break;
        }
        j += m;
        continue;
      }
      if (arr[j] === "\n" && arr[j + 1] === "\n") break;
      j++;
    }
    if (close >= 0) {
      for (let k = i; k < close + run; k++) {
        if (arr[k] !== "\n") arr[k] = " ";
      }
      i = close + run;
    } else {
      i += run;
    }
  }
  return arr.join("");
}
function tokenizeArgs(input) {
  const out = [];
  let i = 0;
  while (i < input.length) {
    while (i < input.length && /\s/.test(input[i])) i++;
    if (i >= input.length) break;
    let token = "";
    let quote = null;
    while (i < input.length) {
      const ch = input[i];
      if (quote) {
        if (ch === "\\" && i + 1 < input.length && (input[i + 1] === quote || input[i + 1] === "\\")) {
          token += input[i + 1];
          i += 2;
          continue;
        }
        if (ch === quote) {
          quote = null;
          i++;
          continue;
        }
        token += ch;
        i++;
      } else {
        if (ch === '"' || ch === "'") {
          quote = ch;
          i++;
          continue;
        }
        if (/\s/.test(ch)) break;
        token += ch;
        i++;
      }
    }
    out.push(token);
  }
  return out;
}
function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\n") starts.push(i + 1);
  }
  return starts;
}
function lineAtOffset(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = lo + hi + 1 >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}
function isContained(inner, outer) {
  return inner.start >= outer.start && inner.end <= outer.end && inner !== outer;
}
function parseTags(text) {
  const masked = maskCode(text);
  const starts = lineIndex(text);
  const opens = [];
  const closes = [];
  let m;
  OPEN_BLOCK.lastIndex = 0;
  while (m = OPEN_BLOCK.exec(masked)) {
    opens.push({
      index: m.index,
      end: m.index + m[0].length,
      name: m[1],
      argsRaw: (m[2] || "").trim()
    });
  }
  CLOSE_BLOCK.lastIndex = 0;
  while (m = CLOSE_BLOCK.exec(masked)) {
    closes.push({ index: m.index, end: m.index + m[0].length, name: m[1] });
  }
  const events = [
    ...opens.map((o) => ({ ...o, kind: "open" })),
    ...closes.map((c) => ({ ...c, kind: "close" }))
  ].sort((a, b) => a.index - b.index);
  const stack = [];
  const blocks = [];
  for (const ev of events) {
    if (ev.kind === "open") {
      stack.push(ev);
      continue;
    }
    let idx = -1;
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].name === ev.name) {
        idx = i;
        break;
      }
    }
    if (idx < 0) continue;
    const open = stack[idx];
    stack.splice(idx, 1);
    const contentStart = open.end;
    const contentEnd = ev.index;
    const argsTokens = tokenizeArgs(open.argsRaw);
    const token = {
      type: open.name,
      raw: text.slice(open.index, ev.end),
      start: open.index,
      end: ev.end,
      startLine: lineAtOffset(starts, open.index),
      endLine: lineAtOffset(starts, Math.max(open.index, ev.end - 1)),
      argsRaw: open.argsRaw,
      argsTokens,
      content: text.slice(contentStart, contentEnd),
      contentStart,
      contentEnd,
      openStart: open.index,
      openEnd: open.end,
      closeStart: ev.index,
      closeEnd: ev.end
    };
    blocks.push(token);
  }
  const topBlocks = blocks.filter((b) => !blocks.some((o) => isContained(b, o)));
  const inline = [];
  INLINE_TAG.lastIndex = 0;
  while (m = INLINE_TAG.exec(masked)) {
    const start = m.index;
    const end = start + m[0].length;
    if (blocks.some((b) => start >= b.start && end <= b.end)) continue;
    const argsRaw = (m[2] || "").trim();
    inline.push({
      type: m[1],
      raw: m[0],
      start,
      end,
      startLine: lineAtOffset(starts, start),
      endLine: lineAtOffset(starts, Math.max(start, end - 1)),
      argsRaw,
      argsTokens: tokenizeArgs(argsRaw)
    });
  }
  return [...topBlocks, ...inline].sort((a, b) => a.start - b.start);
}
function parseNoteVariant(argsTokens) {
  const v = (argsTokens[0] || "info").toLowerCase();
  return v === "warning" || v === "success" || v === "danger" ? v : "info";
}
function parseDetailsSummary(argsRaw, argsTokens) {
  if (argsTokens.length === 0) return "Details";
  if (argsTokens.length === 1) return argsTokens[0] || "Details";
  return argsRaw.trim() || "Details";
}
function parseTabsActive(argsTokens) {
  const n = parseInt(argsTokens[0] || "", 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
function parseBlockquoteArgs(argsTokens) {
  return { author: argsTokens[0] || "", source: argsTokens[1] || "" };
}
var KNOWN_IMAGE_CLASSES = ["align-left", "align-right", "align-center", "no-zoom", "inline"];
var ALIGN_MAP = {
  left: "align-left",
  center: "align-center",
  right: "align-right"
};
function parseImageArgs(argsTokens) {
  let src = "";
  let alt = "";
  let caption = "";
  let width = "";
  let height = "";
  const classes = [];
  let align = "";
  let nozoom = false;
  let inline = false;
  const hasNamed = argsTokens.some((t) => t.includes("=") && t.indexOf("=") > 0);
  if (hasNamed) {
    const named = {};
    const rest = [];
    for (const token of argsTokens) {
      const eq = token.indexOf("=");
      if (eq > 0) named[token.slice(0, eq)] = token.slice(eq + 1);
      else rest.push(token);
    }
    src = named.src || "";
    alt = named.alt || "";
    if (named.align && ALIGN_MAP[named.align]) {
      classes.push(ALIGN_MAP[named.align]);
      align = named.align;
    }
    if (named.nozoom === "true") {
      classes.push("no-zoom");
      nozoom = true;
    }
    if (named.inline === "true") {
      classes.push("inline");
      inline = true;
    }
    if (named.class) {
      for (const c of named.class.split(/\s+/).filter((c2) => KNOWN_IMAGE_CLASSES.includes(c2))) {
        classes.push(c);
      }
    }
    for (const r of rest) {
      if (KNOWN_IMAGE_CLASSES.includes(r)) classes.push(r);
    }
    const captionParts = named.caption ? [named.caption] : [];
    for (const r of rest) if (!KNOWN_IMAGE_CLASSES.includes(r)) captionParts.push(r);
    caption = captionParts.join(" ");
    if (named.size) {
      const parts = named.size.split(/\s+/);
      width = parts[0] || "";
      height = parts[1] || "";
    }
  } else {
    src = argsTokens[0] || "";
    alt = argsTokens[1] || "";
    const trailing = argsTokens.slice(2);
    let cursor = trailing.length - 1;
    if (cursor >= 0 && /^[a-zA-Z][\w-]*$/.test(trailing[cursor])) {
      classes.push(trailing[cursor]);
      cursor--;
    }
    if (cursor >= 0 && /^\d+$/.test(trailing[cursor])) {
      height = trailing[cursor];
      cursor--;
      if (cursor >= 0 && /^\d+$/.test(trailing[cursor])) {
        width = trailing[cursor];
        cursor--;
      } else {
        width = height;
        height = "";
      }
    }
    if (cursor >= 0) caption = trailing.slice(0, cursor + 1).join(" ");
  }
  for (const c of classes) {
    if (c === "align-left") align = "left";
    else if (c === "align-center") align = "center";
    else if (c === "align-right") align = "right";
    else if (c === "no-zoom") nozoom = true;
    else if (c === "inline") inline = true;
  }
  return { src, alt, caption, width, height, classes, nozoom, inline, align };
}
function parseLinkCardArgs(argsTokens) {
  return {
    title: argsTokens[0] || "Link",
    url: argsTokens[1] || "#",
    desc: argsTokens[2] || ""
  };
}
function parsePostLinkCardArgs(argsTokens) {
  return { slug: argsTokens[0] || "" };
}
var TAB_MARKER = /^[ \t]*<!--\s*tab(?:\s+("([^"]*)"|'([^']*)'|(.*?)))?\s*-->[ \t]*$/gm;
var TAB_LEADING_LABEL = /^\s*<!--\s*"([^"]*)"\s*-->\s*/;
function parseTabBlocks(content) {
  const markers = [];
  TAB_MARKER.lastIndex = 0;
  let m;
  while (m = TAB_MARKER.exec(content)) {
    const quoted = m[2] !== void 0 ? m[2] : m[3];
    const bare = m[4] !== void 0 ? m[4].trim() : "";
    markers.push({ index: m.index, end: m.index + m[0].length, label: quoted !== void 0 ? quoted : bare });
  }
  if (markers.length === 0) {
    const trimmed = content.trim();
    return trimmed ? [{ label: "Tab 1", body: trimmed }] : [];
  }
  const blocks = [];
  for (let i = 0; i < markers.length; i++) {
    const start = markers[i].end;
    const end = i + 1 < markers.length ? markers[i + 1].index : content.length;
    let body = content.slice(start, end);
    let label = markers[i].label;
    if (!label) {
      const lead = body.match(TAB_LEADING_LABEL);
      if (lead) {
        label = lead[1];
        body = body.slice(lead[0].length);
      }
    }
    blocks.push({
      label: label || `Tab ${blocks.length + 1}`,
      body: body.trim()
    });
  }
  return blocks;
}
function isTableSeparatorLine(line) {
  const s = line.trim();
  if (!s.includes("|") || !s.includes("-")) return false;
  return /^[\s|:\-]+$/.test(s);
}
function isAtxHeading(line) {
  return /^\s{0,3}#{1,6}(\s|$)/.test(line);
}
function isThematicBreak(line) {
  return /^\s{0,3}((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/.test(line);
}
function fencedLineNumbers(text) {
  const lines = text.split("\n");
  const out = /* @__PURE__ */ new Set();
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].endsWith("\r") ? lines[i].slice(0, -1) : lines[i];
    if (fence) {
      out.add(i + 1);
      const close = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) {
        fence = null;
      }
      continue;
    }
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (open) {
      fence = { char: open[1][0], len: open[1].length };
      out.add(i + 1);
    }
  }
  return out;
}
function findUnspacedTables(text) {
  const lines = text.split("\n");
  const starts = lineIndex(text);
  const out = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].endsWith("\r") ? lines[i].slice(0, -1) : lines[i];
    if (fence) {
      const close = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) fence = null;
      continue;
    }
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (open) {
      fence = { char: open[1][0], len: open[1].length };
      continue;
    }
    if (!line.includes("|") || i === 0 || i + 1 >= lines.length) continue;
    if (!isTableSeparatorLine(lines[i + 1])) continue;
    const prevTrim = lines[i - 1].trim();
    const needsBlank = prevTrim !== "" && !prevTrim.startsWith("|") && !isAtxHeading(prevTrim) && !isThematicBreak(prevTrim) && !/^(?:`{3,}|~{3,})/.test(prevTrim);
    if (!needsBlank) continue;
    let last = i + 1;
    while (last + 1 < lines.length) {
      const next = lines[last + 1];
      if (next.trim() === "" || !next.includes("|")) break;
      if (/^\s{0,3}(`{3,}|~{3,})/.test(next)) break;
      last++;
    }
    const from = starts[i];
    const to = starts[last] + lines[last].length;
    out.push({
      startLine: i + 1,
      endLine: last + 1,
      from,
      to,
      markdown: lines.slice(i, last + 1).join("\n")
    });
    i = last;
  }
  return out;
}
function normalizeUnspacedTables(markdown) {
  const lines = markdown.split("\n");
  const out = [];
  let fence = null;
  let changed = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (fence) {
      out.push(raw);
      const close = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) {
        fence = null;
      }
      continue;
    }
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (open) {
      fence = { char: open[1][0], len: open[1].length };
      out.push(raw);
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const prev = out.length > 0 ? out[out.length - 1] : "";
      const prevTrim = prev.trim();
      const needsBlank = prev.length > 0 && prevTrim !== "" && !prevTrim.startsWith("|") && !isAtxHeading(prevTrim) && !isThematicBreak(prevTrim) && !/^(?:`{3,}|~{3,})/.test(prevTrim);
      if (needsBlank) {
        out.push("");
        changed = true;
      }
    }
    out.push(raw);
  }
  return changed ? out.join("\n") : markdown;
}
function makePostIntro(description, rawMarkdown, maxLen = 150) {
  const clean = (s) => s.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
  if (description && description.trim()) {
    const text2 = clean(description);
    return text2.length <= maxLen ? text2 : text2.slice(0, maxLen) + "...";
  }
  const moreIdx = rawMarkdown.search(/<!--\s*more\s*-->/);
  const source = moreIdx >= 0 ? rawMarkdown.slice(0, moreIdx) : rawMarkdown;
  const body = source.replace(/^---\n[\s\S]*?\n---\n/, "");
  const lines = body.split("\n");
  const para = [];
  let inFence = false;
  for (const line of lines) {
    if (/^\s{0,3}(`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      if (para.length) break;
      continue;
    }
    if (inFence) continue;
    if (!line.trim()) {
      if (para.length) break;
      continue;
    }
    if (/^\s{0,3}(#{1,6}\s|>|\||[-*+]\s|\d+\.\s|<!--)/.test(line)) {
      if (para.length) break;
      continue;
    }
    para.push(line.trim());
  }
  const text = clean(para.join(" ") || body);
  return text.length <= maxLen ? text : text.slice(0, maxLen) + "...";
}

// src/dom.ts
var LINK_CARD_ICONS = {
  external: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14 21 3"/></svg>',
  post: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>',
  github: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>'
};
function iconForUrl(url) {
  try {
    const host = new URL(url).hostname;
    if (/(^|\.)(github\.com|github\.io|githubusercontent\.com)$/i.test(host)) {
      return LINK_CARD_ICONS.github;
    }
  } catch {
  }
  return LINK_CARD_ICONS.external;
}
function h(tag, className, attrs) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
function setIcon(slot, svg) {
  slot.innerHTML = svg;
}
function buildImageFigure(args, resolveSrc) {
  const classes = ["image-figure", ...args.classes];
  const figure = h("figure", classes.join(" "));
  const img = h("img");
  img.setAttribute("src", resolveSrc(args.src));
  img.setAttribute("alt", args.alt);
  img.setAttribute("loading", "lazy");
  img.setAttribute("decoding", "async");
  if (args.classes.length) img.className = args.classes.join(" ");
  const styles = [];
  if (args.width) styles.push(`width:${args.width}px`);
  if (args.height) styles.push(`height:${args.height}px`);
  if (styles.length) img.setAttribute("style", styles.join(";"));
  figure.appendChild(img);
  if (args.caption) {
    const cap = h("figcaption");
    cap.textContent = args.caption;
    figure.appendChild(cap);
  }
  return figure;
}
function renderImageToken(token, resolveSrc) {
  return buildImageFigure(parseImageArgs(token.argsTokens), resolveSrc);
}
function buildLinkCard(token) {
  const { title, url, desc } = parseLinkCardArgs(token.argsTokens);
  const a = h("a", "tag-link-card", { href: url, target: "_blank", rel: "noopener" });
  const icon = h("span", "link-card-icon");
  icon.setAttribute("aria-hidden", "true");
  setIcon(icon, iconForUrl(url));
  const body = h("span", "link-card-body");
  const t = h("span", "link-card-title");
  t.textContent = title;
  body.appendChild(t);
  if (desc) {
    const d = h("span", "link-card-desc");
    d.textContent = desc;
    body.appendChild(d);
  }
  const u = h("span", "link-card-url");
  u.textContent = url;
  body.appendChild(u);
  a.append(icon, body);
  return a;
}
function buildPostLinkCard(data, open) {
  const a = h("a", "tag-link-card tag-post-card", { href: "#", "data-shion-post-link": "1" });
  if (data.coverSrc) {
    const icon = h("span", "link-card-icon link-card-icon--cover");
    const img = h("img");
    img.setAttribute("src", data.coverSrc);
    img.setAttribute("alt", "");
    img.setAttribute("loading", "lazy");
    img.setAttribute("decoding", "async");
    icon.appendChild(img);
    a.appendChild(icon);
  } else {
    const icon = h("span", "link-card-icon");
    icon.setAttribute("aria-hidden", "true");
    setIcon(icon, LINK_CARD_ICONS.post);
    a.appendChild(icon);
  }
  const body = h("span", "link-card-body");
  const t = h("span", "link-card-title");
  t.textContent = data.title;
  body.appendChild(t);
  if (data.desc) {
    const d = h("span", "link-card-desc");
    d.textContent = data.desc;
    body.appendChild(d);
  }
  a.appendChild(body);
  a.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    open();
  });
  return a;
}
function buildNoteShell(variant) {
  const div = h("div", `note note-${variant}`);
  return div;
}
function buildDetailsShell(token) {
  const summaryText = parseDetailsSummary(token.argsRaw, token.argsTokens);
  const details = h("details", "tag-details");
  const summary = h("summary");
  summary.textContent = summaryText;
  const body = h("div", "tag-details-body");
  const inner = h("div", "tag-details-inner");
  body.appendChild(inner);
  details.append(summary, body);
  return { details, body: inner };
}
function buildTabsShell(token) {
  const activeIndex = parseTabsActive(token.argsTokens);
  const blocks = parseTabBlocks(token.content || "");
  const root = h("div", "tabs");
  const header = h("div", "tabs-header");
  const contentEl = h("div", "tabs-content");
  const panels = [];
  const buttons = [];
  blocks.forEach((block, i) => {
    const btn = h("button", `tab-btn${i === activeIndex ? " active" : ""}`, {
      type: "button",
      "data-tab": String(i)
    });
    btn.textContent = block.label;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      selectTab(i);
    });
    buttons.push(btn);
    header.appendChild(btn);
    const panel = h("div", `tab-panel${i === activeIndex ? " active" : ""}`, {
      "data-tab": String(i)
    });
    contentEl.appendChild(panel);
    panels.push({ label: block.label, body: block.body, container: panel });
  });
  function selectTab(index) {
    buttons.forEach((b, i) => b.classList.toggle("active", i === index));
    panels.forEach((p, i) => p.container.classList.toggle("active", i === index));
  }
  root.append(header, contentEl);
  return { root, panels };
}
function buildStyledBlockquote(token) {
  const { author, source } = parseBlockquoteArgs(token.argsTokens);
  const quote = h("blockquote", "styled-blockquote");
  let footer = null;
  if (author) {
    footer = h("footer", "blockquote-footer");
    footer.appendChild(document.createTextNode(`\u2014 ${author}`));
    if (source) {
      footer.appendChild(document.createTextNode(", "));
      const cite = h("cite");
      cite.textContent = source;
      footer.appendChild(cite);
    }
  }
  return { quote, footer };
}
function noteVariantOf(token) {
  return parseNoteVariant(token.argsTokens);
}
function postSlugOf(token) {
  return parsePostLinkCardArgs(token.argsTokens).slug;
}

// src/paths.ts
var import_obsidian = require("obsidian");
var EXTERNAL_RE = /^(?:https?:|data:|file:|app:)/i;
function findAssetFile(app, src, sourcePath) {
  const clean = src.split("#")[0].split("?")[0].replace(/^\/+/, "");
  if (!clean) return null;
  let file = app.vault.getAbstractFileByPath(clean);
  if (!file && sourcePath) {
    const dir = sourcePath.includes("/") ? sourcePath.slice(0, sourcePath.lastIndexOf("/")) : "";
    if (dir) file = app.vault.getAbstractFileByPath(`${dir}/${clean}`);
  }
  if (!file) {
    const dest = app.metadataCache.getFirstLinkpathDest(clean, sourcePath || "");
    if (dest) file = dest;
  }
  if (!file) {
    const base = clean.split("/").pop();
    if (base) {
      file = app.vault.getFiles().find((f) => f.name === base) || null;
    }
  }
  return file instanceof import_obsidian.TFile ? file : null;
}
function fileResourceUrl(app, file) {
  const adapter = app.vault.adapter;
  if (typeof adapter.getResourcePath === "function") {
    return adapter.getResourcePath(file.path);
  }
  return app.vault.getResourcePath(file);
}
function diskFileExists(absPath) {
  try {
    const win = typeof window !== "undefined" ? window : null;
    const req = win?.require ?? globalThis.require;
    if (typeof req === "function") {
      const fs = req("fs");
      if (typeof fs?.existsSync === "function") return !!fs.existsSync(absPath);
    }
  } catch {
  }
  return null;
}
function resolveSiblingAssetUrl(app, src) {
  const raw = src.split("#")[0].split("?")[0];
  if (!raw.startsWith("/")) return null;
  const rel = raw.replace(/^\/+/, "");
  if (!rel || rel.split("/").some((part) => part === "..")) return null;
  const adapter = app.vault.adapter;
  if (!adapter) return null;
  const prefix = adapter.resourcePathPrefix;
  if (typeof prefix !== "string" || !prefix) return null;
  let base = "";
  try {
    base = typeof adapter.getBasePath === "function" ? adapter.getBasePath() : typeof adapter.basePath === "string" ? adapter.basePath : "";
  } catch {
    base = "";
  }
  if (!base) return null;
  const normalizedBase = base.replace(/\\/g, "/").replace(/\/+$/, "");
  const slash = normalizedBase.lastIndexOf("/");
  if (slash <= 0) return null;
  const parent = normalizedBase.slice(0, slash);
  const absPath = `${parent}/${rel}`;
  if (diskFileExists(absPath) === false) return null;
  try {
    const fileUrl = absPath.startsWith("/") ? new URL(`file://${absPath}`) : new URL(`file:///${absPath}`);
    let suffix;
    if (fileUrl.href.startsWith("file:///")) suffix = fileUrl.href.substring(8);
    else if (fileUrl.href.startsWith("file://")) suffix = "%5C%5C" + fileUrl.href.substring(7);
    else suffix = fileUrl.href;
    return prefix + suffix;
  } catch {
    return null;
  }
}
function resolveAssetSrc(app, src, sourcePath) {
  if (!src || EXTERNAL_RE.test(src)) return src;
  const file = findAssetFile(app, src, sourcePath);
  if (file) return fileResourceUrl(app, file);
  const sibling = resolveSiblingAssetUrl(app, src);
  if (sibling) return sibling;
  return src;
}
function resolveExistingAssetSrc(app, src, sourcePath) {
  if (!src) return "";
  if (EXTERNAL_RE.test(src)) return src;
  const file = findAssetFile(app, src, sourcePath);
  if (file) return fileResourceUrl(app, file);
  return resolveSiblingAssetUrl(app, src) ?? "";
}
function makeSrcResolver(app, sourcePath) {
  return (src) => resolveAssetSrc(app, src, sourcePath);
}
async function resolvePostCard(app, slug, sourcePath) {
  if (!slug) return null;
  const files = app.vault.getMarkdownFiles();
  const exact = files.find((f) => f.basename === slug);
  const loose = exact || files.find((f) => f.path === slug || f.path === `${slug}.md`) || files.find((f) => f.basename.startsWith(slug)) || files.find((f) => f.basename.includes(slug));
  if (!loose) return null;
  const cache = app.metadataCache.getFileCache(loose);
  const fm = cache?.frontmatter || {};
  const title = typeof fm.title === "string" && fm.title ? fm.title : loose.basename;
  const description = typeof fm.description === "string" ? fm.description : void 0;
  let raw = "";
  try {
    raw = await app.vault.cachedRead(loose);
  } catch {
    raw = "";
  }
  const desc = makePostIntro(description, raw, 150);
  const cover = typeof fm.cover === "string" ? fm.cover : "";
  const coverSrc = cover ? resolveExistingAssetSrc(app, cover, loose.path) : "";
  return {
    title,
    url: loose.path,
    desc,
    coverSrc,
    filePath: loose.path
  };
}
function openPostFile(app, filePath, sourcePath) {
  app.workspace.openLinkText(filePath, sourcePath || "", false);
}

// src/reading.ts
var BLOCK_TYPES = /* @__PURE__ */ new Set(["note", "details", "tabs", "blockquote"]);
var parseCache = /* @__PURE__ */ new Map();
var MAX_CACHE = 6;
function getParsedTokens(text) {
  const cached = parseCache.get(text);
  if (cached) return cached;
  const parsed = parseTags(text);
  parseCache.set(text, parsed);
  if (parseCache.size > MAX_CACHE) {
    const first = parseCache.keys().next().value;
    if (first !== void 0) parseCache.delete(first);
  }
  return parsed;
}
function isBlockToken(token) {
  return BLOCK_TYPES.has(token.type);
}
async function renderMarkdownChunk(plugin, container, markdown, sourcePath, ctx) {
  if (!markdown.trim()) return;
  const child = new import_obsidian2.MarkdownRenderChild(container);
  if (ctx) ctx.addChild(child);
  await import_obsidian2.MarkdownRenderer.render(plugin.app, markdown, container, sourcePath, child);
}
async function renderMixedMarkdown(plugin, container, markdown, sourcePath, ctx) {
  if (!markdown.trim()) return;
  markdown = normalizeUnspacedTables(markdown);
  const tokens = parseTags(markdown);
  if (tokens.length === 0) {
    await renderMarkdownChunk(plugin, container, markdown, sourcePath, ctx);
    return;
  }
  let cursor = 0;
  for (const token of tokens) {
    if (token.start > cursor) {
      const chunk = markdown.slice(cursor, token.start);
      if (chunk.trim()) {
        await renderMarkdownChunk(plugin, container, chunk, sourcePath, ctx);
      }
    }
    if (isBlockToken(token)) {
      await renderBlockToken(plugin, container, token, sourcePath, ctx);
    } else {
      await renderInlineToken(plugin, container, token, sourcePath);
    }
    cursor = token.end;
  }
  if (cursor < markdown.length) {
    const rest = markdown.slice(cursor);
    if (rest.trim()) {
      await renderMarkdownChunk(plugin, container, rest, sourcePath, ctx);
    }
  }
}
async function renderBlockToken(plugin, container, token, sourcePath, ctx) {
  const content = (token.content || "").trim();
  switch (token.type) {
    case "note": {
      const variant = noteVariantOf(token);
      const box = buildNoteShell(variant);
      container.appendChild(box);
      await renderMixedMarkdown(plugin, box, content, sourcePath, ctx);
      break;
    }
    case "details": {
      const { details, body: inner } = buildDetailsShell(token);
      container.appendChild(details);
      await renderMixedMarkdown(plugin, inner, content, sourcePath, ctx);
      break;
    }
    case "tabs": {
      const { root, panels } = buildTabsShell(token);
      container.appendChild(root);
      for (const panel of panels) {
        await renderMixedMarkdown(plugin, panel.container, panel.body, sourcePath, ctx);
      }
      break;
    }
    case "blockquote": {
      const { quote, footer } = buildStyledBlockquote(token);
      container.appendChild(quote);
      await renderMixedMarkdown(plugin, quote, content, sourcePath, ctx);
      if (footer) quote.appendChild(footer);
      break;
    }
  }
}
async function renderInlineToken(plugin, container, token, sourcePath) {
  switch (token.type) {
    case "image": {
      container.appendChild(renderImageToken(token, makeSrcResolver(plugin.app, sourcePath)));
      break;
    }
    case "linkCard": {
      container.appendChild(buildLinkCard(token));
      break;
    }
    case "postLinkCard": {
      const slug = postSlugOf(token);
      const post = await resolvePostCard(plugin.app, slug, sourcePath);
      if (!post) {
        const p = document.createElement("p");
        p.textContent = `Post not found: ${slug}`;
        container.appendChild(p);
        return;
      }
      container.appendChild(
        buildPostLinkCard(post, () => openPostFile(plugin.app, post.filePath, sourcePath))
      );
      break;
    }
  }
}
function createReadingPostProcessor(plugin) {
  return async (el, ctx) => {
    const preview = el.closest(".markdown-preview-view");
    if (preview) preview.classList.add("shion-doc");
    const rendered = el.closest(".markdown-rendered");
    if (rendered) rendered.classList.add("shion-doc");
    if (el.classList.contains("shion-tag-consumed")) {
      el.classList.remove("shion-tag-consumed");
    }
    if (el.dataset.shionConsumed === "1") {
      delete el.dataset.shionConsumed;
    }
    el.style.removeProperty("display");
    el.style.removeProperty("height");
    if (!plugin.settings.readingEnabled) return;
    if (document.body.classList.contains("shion-plain")) return;
    const info = ctx.getSectionInfo(el);
    if (!info) return;
    const lineStart = info.lineStart + 1;
    const lineEnd = info.lineEnd + 1;
    const text = info.text;
    if (!text || !text.includes("{%")) {
      await normalizeTableSection(plugin, el, ctx, lineStart, lineEnd, text);
      return;
    }
    const tokens = getParsedTokens(text);
    if (tokens.length === 0) return;
    const blocks = tokens.filter(isBlockToken);
    let anchorBlock = null;
    for (const block of blocks) {
      if (block.startLine >= lineStart && block.startLine <= lineEnd) {
        anchorBlock = block;
        break;
      }
      if (lineStart > block.startLine && lineStart <= block.endLine) {
        el.classList.add("shion-tag-consumed");
        el.dataset.shionConsumed = "1";
        return;
      }
    }
    if (anchorBlock) {
      el.empty();
      const wrapper2 = document.createElement("div");
      wrapper2.className = "shion-tag-render";
      el.appendChild(wrapper2);
      const sourcePath2 = ctx.sourcePath || "";
      await renderBlockToken(plugin, wrapper2, anchorBlock, sourcePath2, ctx);
      return;
    }
    const starts = lineIndex(text);
    const sectionStart = starts[lineStart - 1] ?? 0;
    const sectionEnd = lineEnd < starts.length ? starts[lineEnd] : text.length;
    const inlineTokens = tokens.filter(
      (t) => !isBlockToken(t) && t.start >= sectionStart && t.end <= sectionEnd
    );
    if (inlineTokens.length === 0) {
      await normalizeTableSection(plugin, el, ctx, lineStart, lineEnd, text);
      return;
    }
    const sectionMd = text.slice(sectionStart, sectionEnd);
    const sourcePath = ctx.sourcePath || "";
    el.empty();
    const wrapper = document.createElement("div");
    wrapper.className = "shion-tag-render";
    el.appendChild(wrapper);
    await renderMixedMarkdown(plugin, wrapper, sectionMd, sourcePath, ctx);
  };
}
async function normalizeTableSection(plugin, el, ctx, lineStart, lineEnd, text) {
  if (!text.includes("|")) return;
  const starts = lineIndex(text);
  const sectionStart = starts[lineStart - 1] ?? 0;
  const sectionEnd = lineEnd < starts.length ? starts[lineEnd] : text.length;
  const sectionMd = text.slice(sectionStart, sectionEnd);
  const normalized = normalizeUnspacedTables(sectionMd);
  if (normalized === sectionMd) return;
  el.empty();
  const wrapper = document.createElement("div");
  wrapper.className = "shion-tag-render";
  el.appendChild(wrapper);
  await renderMixedMarkdown(plugin, wrapper, sectionMd, ctx.sourcePath || "", ctx);
}

// src/livepreview.ts
var import_view = require("@codemirror/view");
var import_state = require("@codemirror/state");
var import_obsidian3 = require("obsidian");

// src/lp-model.ts
var BLOCK_TYPES2 = /* @__PURE__ */ new Set(["note", "details", "tabs", "blockquote"]);
var TAB_COMMENT = /^\s*<!--\s*tab(?:\s+("([^"]*)"|'([^']*)'|(.*?)))?\s*-->\s*$/;
function overlaps(sel, from, to) {
  if (sel.from === sel.to) return sel.from >= from && sel.from <= to;
  return sel.from < to && sel.to > from;
}
function selectionTouches(selections, from, to) {
  return selections.some((s) => overlaps(s, from, to));
}
function lineOfOffset(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = lo + hi + 1 >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}
var cachedAnalysis = null;
function analyze(text) {
  if (cachedAnalysis && cachedAnalysis.text === text) return cachedAnalysis;
  const lines = text.split("\n");
  const starts = lineIndex(text);
  const cache = {
    text,
    tokens: parseTags(text),
    tables: findUnspacedTables(text),
    fenced: fencedLineNumbers(text),
    starts,
    lines
  };
  if (text.length <= 512 * 1024) cachedAnalysis = cache;
  return cache;
}
var tabCommentRegex = TAB_COMMENT;
function isTabCommentLine(raw) {
  return tabCommentRegex.test(raw.trim());
}
function computeLivePreviewItems(text, selections, options = {}) {
  const renderNotes = options.renderNotes !== false;
  const renderBlocks = options.renderBlocks !== false;
  const renderInline = options.renderInline !== false;
  const { tokens, tables, fenced, starts, lines } = analyze(text);
  const lineStart = (line) => starts[line - 1] ?? 0;
  const lineEndNoNewline = (line) => line < starts.length ? starts[line] - 1 : text.length;
  const lineOf = (offset) => lineOfOffset(starts, offset);
  const items = [];
  const lineClasses = /* @__PURE__ */ new Map();
  const addLineClass = (line0, cls) => {
    const list = lineClasses.get(line0);
    if (list) {
      if (!list.includes(cls)) list.push(cls);
    } else {
      lineClasses.set(line0, [cls]);
    }
  };
  const markSource = (from, to) => {
    if (to > from && !selectionTouches(selections, from, to)) {
      items.push({ kind: "mark", from, to, className: "shion-lp-tag-source" });
    }
  };
  const markTabComments = (openLine, closeLine) => {
    for (let line = openLine + 1; line < closeLine; line++) {
      const raw = text.slice(lineStart(line), lineEndNoNewline(line));
      if (!isTabCommentLine(raw)) continue;
      const lead = raw.length - raw.trimStart().length;
      markSource(lineStart(line) + lead, lineEndNoNewline(line));
    }
  };
  const replacedRanges = [];
  const inReplacedRange = (offset) => replacedRanges.some(([from, to]) => offset >= from && offset <= to);
  for (const table of tables) {
    if (selectionTouches(selections, table.from, table.to)) continue;
    items.push({
      kind: "widget",
      from: table.from,
      to: table.to,
      widget: "table",
      markdown: table.markdown
    });
    replacedRanges.push([table.from, table.to]);
  }
  for (const token of tokens) {
    if (!BLOCK_TYPES2.has(token.type)) {
      if (!renderInline) {
        markSource(token.start, token.end);
        continue;
      }
      if (selectionTouches(selections, token.start, token.end)) continue;
      items.push({
        kind: "widget",
        from: token.start,
        to: token.end,
        widget: token.type,
        token
      });
      continue;
    }
    const openStart = token.openStart;
    const openEnd = token.openEnd;
    const closeStart = token.closeStart;
    const closeEnd = token.closeEnd;
    const openLine = lineOf(openStart);
    const closeLine = lineOf(closeStart);
    const openMarkerRaw = text.slice(openStart, openEnd).trim();
    const closeMarkerRaw = text.slice(closeStart, closeEnd).trim();
    const openLineSlice = () => text.slice(lineStart(openLine), lineEndNoNewline(openLine));
    const closeLineSlice = () => text.slice(lineStart(closeLine), lineEndNoNewline(closeLine));
    const openWholeLine = openLineSlice().trim() === openMarkerRaw;
    const closeWholeLine = closeLineSlice().trim() === closeMarkerRaw;
    const showRendered = token.type === "note" ? renderNotes : renderBlocks;
    if (!showRendered) {
      markSource(openStart, openEnd);
      markSource(closeStart, closeEnd);
      if (token.type === "tabs") markTabComments(openLine, closeLine);
      continue;
    }
    if (token.type !== "note") {
      if (!openWholeLine || !closeWholeLine) {
        markSource(openStart, openEnd);
        markSource(closeStart, closeEnd);
        continue;
      }
      const blockFrom = lineStart(openLine);
      const blockTo = lineEndNoNewline(closeLine);
      if (selectionTouches(selections, blockFrom, blockTo)) {
        markSource(openStart, openEnd);
        markSource(closeStart, closeEnd);
        if (token.type === "tabs") markTabComments(openLine, closeLine);
        continue;
      }
      items.push({
        kind: "widget",
        from: blockFrom,
        to: blockTo,
        widget: "block",
        token
      });
      replacedRanges.push([blockFrom, blockTo]);
      continue;
    }
    if (openWholeLine) {
      const from = lineStart(openLine);
      const to = lineEndNoNewline(openLine);
      if (!selectionTouches(selections, from, to) && to > from) {
        items.push({ kind: "hide", from, to });
        addLineClass(openLine - 1, "shion-lp-hidden-marker-line");
      }
    } else {
      markSource(openStart, openEnd);
    }
    if (closeWholeLine) {
      const from = lineStart(closeLine);
      const to = lineEndNoNewline(closeLine);
      if (!selectionTouches(selections, from, to) && to > from) {
        items.push({ kind: "hide", from, to });
        addLineClass(closeLine - 1, "shion-lp-hidden-marker-line");
      }
    } else {
      markSource(closeStart, closeEnd);
    }
    if (!openWholeLine || !closeWholeLine) continue;
    const firstContentLine = openLine + 1;
    const lastContentLine = closeLine - 1;
    if (lastContentLine < firstContentLine) continue;
    const variant = parseNoteVariant(token.argsTokens);
    const allContentLines = [];
    for (let line = firstContentLine; line <= lastContentLine; line++) {
      allContentLines.push(line);
    }
    const firstStyled = allContentLines[0];
    const lastStyled = allContentLines[allContentLines.length - 1];
    allContentLines.forEach((line, index) => {
      const classes = ["shion-lp", "shion-lp-note", `shion-lp-note-${variant}`];
      if (line === firstStyled) classes.push("shion-lp-note-first");
      if (line === lastStyled) classes.push("shion-lp-note-last");
      if (fenced.has(line)) {
        classes.push("shion-lp-note-code");
        const prevFenced = index > 0 && fenced.has(allContentLines[index - 1]);
        const nextFenced = index < allContentLines.length - 1 && fenced.has(allContentLines[index + 1]);
        if (!prevFenced) classes.push("shion-lp-note-code-first");
        if (!nextFenced) classes.push("shion-lp-note-code-last");
      }
      addLineClass(line - 1, classes.join(" "));
    });
  }
  const collectHighlights = (lineIndex2) => {
    if (fenced.has(lineIndex2 + 1)) return;
    const raw = lines[lineIndex2] ?? "";
    if (!raw.includes("==")) return;
    const lineFrom = starts[lineIndex2];
    if (inReplacedRange(lineFrom)) return;
    let i = 0;
    let open = -1;
    while (i < raw.length) {
      const ch = raw[i];
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === "`") {
        let n = 0;
        while (raw[i + n] === "`") n++;
        const closure = raw.indexOf("`".repeat(n), i + n);
        i = closure !== -1 ? closure + n : i + n;
        continue;
      }
      if (ch === "=" && raw[i + 1] === "=") {
        if (open === -1) {
          const next = raw[i + 2];
          if (next !== void 0 && !/\s/.test(next) && next !== "=") open = i + 2;
        } else {
          const prev = raw[i - 1];
          if (prev !== void 0 && !/\s/.test(prev) && prev !== "=") {
            if (i > open) {
              items.push({
                kind: "mark",
                from: lineFrom + open,
                to: lineFrom + i,
                className: "shion-lp-highlight"
              });
              items.push({ kind: "hl-pad", from: lineFrom + open, side: "start" });
              items.push({ kind: "hl-pad", from: lineFrom + i, side: "end" });
            }
            open = -1;
          }
        }
        i += 2;
        continue;
      }
      i++;
    }
  };
  for (let i = 0; i < lines.length; i++) collectHighlights(i);
  const leadingCols = (raw) => {
    let cols = 0;
    for (const ch of raw) {
      if (ch === " ") cols++;
      else if (ch === "	") cols += 4;
      else break;
    }
    return cols;
  };
  const LIST_MARKER_RE = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+/;
  const listMarkerIndent = (index) => {
    const m = LIST_MARKER_RE.exec(lines[index] ?? "");
    return m ? leadingCols(m[1]) : null;
  };
  const quoteIndentCols = (index) => {
    const raw = lines[index] ?? "";
    const m = /^([ \t]*)>/.exec(raw);
    return m ? leadingCols(m[1]) : null;
  };
  const quoteInListContext = (index, cols) => {
    for (let j = index - 1; j >= 0; j--) {
      const raw = lines[j] ?? "";
      if (raw.trim() === "") return false;
      if (/^[ \t]*>/.test(raw)) continue;
      const marker = listMarkerIndent(j);
      if (marker !== null) return marker <= cols;
      if (leadingCols(raw) < cols) return false;
    }
    return false;
  };
  const lineIsQuote = (index) => {
    if (fenced.has(index + 1)) return false;
    const cols = quoteIndentCols(index);
    if (cols === null) return false;
    if (cols <= 3) return true;
    return quoteInListContext(index, cols);
  };
  const enclosingListIndent = (index, cols) => {
    for (let j = index - 1; j >= 0; j--) {
      const raw = lines[j] ?? "";
      if (raw.trim() === "") return null;
      if (quoteIndentCols(j) !== null) continue;
      const marker = listMarkerIndent(j);
      if (marker !== null) return marker <= cols ? marker : null;
      if (leadingCols(raw) < cols) return null;
    }
    return null;
  };
  const indentClass = (cols) => Math.min(16, Math.max(0, cols));
  const replacedLineSpan = (fromOffset, toOffset) => [
    lineOf(fromOffset),
    lineOf(Math.max(fromOffset, toOffset - 1))
  ];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const from = starts[i];
    const to = i < starts.length - 1 ? starts[i + 1] - 1 : text.length;
    if (line.trim() === "") {
      if (i === lines.length - 1) continue;
      if (fenced.has(i + 1)) continue;
      if (inReplacedRange(from)) continue;
      if (selectionTouches(selections, from, to)) continue;
      const adjacentWidget = replacedRanges.some(([wf, wt]) => {
        const [startLine, endLine] = replacedLineSpan(wf, wt);
        return endLine === i || startLine === i + 2;
      });
      addLineClass(i, adjacentWidget ? "shion-lp-widget-gap-line" : "shion-lp-paragraph-gap");
      continue;
    }
    if (lineIsQuote(i) && !inReplacedRange(from)) {
      const prevQuote = i > 0 && lineIsQuote(i - 1);
      const nextQuote = i + 1 < lines.length && lineIsQuote(i + 1);
      const classes = ["shion-lp-quote-line"];
      if (!prevQuote) classes.push("shion-lp-quote-first");
      if (!nextQuote) classes.push("shion-lp-quote-last");
      const cols = quoteIndentCols(i) ?? 0;
      const listIndent = enclosingListIndent(i, cols);
      if (listIndent !== null) {
        classes.push(`shion-lp-quote-list-${indentClass(listIndent)}`);
      }
      addLineClass(i, classes.join(" "));
      continue;
    }
    const markerIndent = listMarkerIndent(i);
    if (markerIndent !== null) {
      addLineClass(i, `shion-lp-list-indent-${indentClass(markerIndent)}`);
    }
  }
  for (const [line0, classes] of lineClasses) {
    items.push({
      kind: "line",
      from: starts[line0] ?? 0,
      className: classes.join(" ")
    });
  }
  return items.sort((a, b) => a.from - b.from);
}

// src/livepreview.ts
var shionRefreshEffect = import_state.StateEffect.define();
function widgetKey(item) {
  return [
    item.widget,
    item.token?.raw || "",
    item.markdown || ""
  ].join("|");
}
var HighlightPadWidget = class _HighlightPadWidget extends import_view.WidgetType {
  constructor(side) {
    super();
    this.side = side;
  }
  eq(other) {
    return other instanceof _HighlightPadWidget && other.side === this.side;
  }
  toDOM() {
    const span = document.createElement("span");
    span.className = `shion-lp-highlight-pad shion-lp-highlight-pad-${this.side}`;
    span.setAttribute("aria-hidden", "true");
    return span;
  }
  ignoreEvent() {
    return true;
  }
};
var ShionWidget = class _ShionWidget extends import_view.WidgetType {
  constructor(item, plugin) {
    super();
    this.item = item;
    this.plugin = plugin;
    this.key = widgetKey(item);
  }
  eq(other) {
    return other instanceof _ShionWidget && other.key === this.key;
  }
  toDOM(view) {
    const item = this.item;
    const sourcePath = view.state.field(import_obsidian3.editorInfoField, false)?.file?.path || "";
    const wrapper = document.createElement("span");
    wrapper.className = "shion-lp-widget";
    switch (item.widget) {
      case "image": {
        if (!item.token) break;
        wrapper.classList.add("shion-lp-image-widget");
        const figure = renderImageToken(
          item.token,
          makeSrcResolver(this.plugin.app, sourcePath)
        );
        const img = figure.querySelector("img");
        img?.addEventListener("load", () => view.requestMeasure());
        wrapper.appendChild(figure);
        wrapper.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          view.dispatch({ selection: { anchor: item.from } });
          view.focus();
        });
        break;
      }
      case "linkCard": {
        if (!item.token) break;
        wrapper.appendChild(buildLinkCard(item.token));
        break;
      }
      case "postLinkCard": {
        if (!item.token) break;
        const slug = item.token.argsTokens[0] || "";
        resolvePostCard(this.plugin.app, slug, sourcePath).then((post) => {
          if (!post) {
            wrapper.textContent = `Post not found: ${slug}`;
            view.requestMeasure();
            return;
          }
          wrapper.appendChild(
            buildPostLinkCard(
              post,
              () => openPostFile(this.plugin.app, post.filePath, sourcePath)
            )
          );
          view.requestMeasure();
        });
        break;
      }
      case "block": {
        if (!item.token) break;
        wrapper.classList.add("shion-lp-block-widget", "markdown-rendered", "shion-doc");
        wrapper.addEventListener("mousedown", (ev) => {
          const target = ev.target;
          if (target && target.closest("a, button, summary, input, label")) return;
          ev.preventDefault();
          view.dispatch({ selection: { anchor: item.from } });
          view.focus();
        });
        const token = item.token;
        void renderBlockToken(this.plugin, wrapper, token, sourcePath, null).then(() => view.requestMeasure()).catch(() => {
        });
        break;
      }
      case "table": {
        wrapper.classList.add("shion-lp-table-widget");
        const tableEl = document.createElement("div");
        wrapper.appendChild(tableEl);
        wrapper.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          view.dispatch({ selection: { anchor: item.from } });
          view.focus();
        });
        const child = new import_obsidian3.MarkdownRenderChild(tableEl);
        void import_obsidian3.MarkdownRenderer.render(
          this.plugin.app,
          item.markdown || "",
          tableEl,
          sourcePath,
          child
        ).then(() => view.requestMeasure());
        break;
      }
    }
    return wrapper;
  }
  ignoreEvent() {
    return true;
  }
};
function buildDecorations(state, plugin) {
  if (!plugin.settings.livePreviewEnabled) return import_view.Decoration.none;
  if (typeof document !== "undefined" && document.body.classList.contains("shion-plain")) {
    return import_view.Decoration.none;
  }
  const livePreview = state.field(import_obsidian3.editorLivePreviewField, false);
  if (livePreview === false) return import_view.Decoration.none;
  const text = state.doc.toString();
  if (!text) return import_view.Decoration.none;
  const selections = state.selection.ranges.map((r) => ({
    from: r.from,
    to: r.to
  }));
  const items = computeLivePreviewItems(text, selections, {
    renderNotes: plugin.settings.livePreviewNotes,
    renderBlocks: plugin.settings.livePreviewBlocks,
    renderInline: plugin.settings.livePreviewInline
  });
  if (items.length === 0) return import_view.Decoration.none;
  const ranges = [];
  for (const item of items) {
    if (item.kind === "line") {
      ranges.push(import_view.Decoration.line({ class: item.className }).range(item.from));
    } else if (item.kind === "mark") {
      if (item.to > item.from) {
        ranges.push(import_view.Decoration.mark({ class: item.className }).range(item.from, item.to));
      }
    } else if (item.kind === "hl-pad") {
      const widget = new HighlightPadWidget(item.side);
      ranges.push(
        import_view.Decoration.widget({ widget, side: item.side === "start" ? -1 : 1 }).range(item.from)
      );
    } else if (item.kind === "hide") {
      if (item.to > item.from) {
        ranges.push(import_view.Decoration.replace({}).range(item.from, item.to));
      }
    } else {
      if (item.to <= item.from) continue;
      const widget = new ShionWidget(item, plugin);
      const spec = item.widget === "table" || item.widget === "block" ? { widget, block: true } : { widget };
      ranges.push(import_view.Decoration.replace(spec).range(item.from, item.to));
    }
  }
  return import_view.Decoration.set(ranges, true);
}
function createLivePreviewExtension(plugin) {
  return import_state.StateField.define({
    create(state) {
      return buildDecorations(state, plugin);
    },
    update(deco, tr) {
      const modeChanged = tr.startState.field(import_obsidian3.editorLivePreviewField, false) !== tr.state.field(import_obsidian3.editorLivePreviewField, false);
      const forced = tr.effects.some((e) => e.is(shionRefreshEffect));
      if (tr.docChanged || tr.selection || modeChanged || forced) {
        return buildDecorations(tr.state, plugin);
      }
      return deco.map(tr.changes);
    },
    provide: (field) => import_view.EditorView.decorations.from(field)
  });
}

// src/types.ts
var DEFAULT_SETTINGS = {
  readingEnabled: true,
  livePreviewEnabled: true,
  livePreviewNotes: true,
  livePreviewBlocks: true,
  livePreviewInline: true,
  remoteFont: true,
  readingLineNumbers: true
};

// src/main.ts
var FONT_STYLE_ID = "shion-writer-font";
var CodeLineNumberManager = class {
  constructor(plugin) {
    this.plugin = plugin;
    this.scheduled = false;
    this.retryTimers = /* @__PURE__ */ new WeakMap();
    this.observer = null;
  }
  start() {
    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(document.body, { childList: true, subtree: true });
    this.schedule();
  }
  stop() {
    this.observer?.disconnect();
    this.observer = null;
  }
  schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    window.setTimeout(() => {
      this.scheduled = false;
      this.processAll();
    }, 60);
  }
  processAll() {
    if (!this.plugin.settings.readingEnabled || !this.plugin.settings.readingLineNumbers || document.body.classList.contains("shion-plain")) {
      return;
    }
    const codes = document.querySelectorAll(".shion-doc pre > code");
    codes.forEach((code) => this.processCode(code));
  }
  processCode(code) {
    const pre = code.parentElement;
    if (!pre || pre.classList.contains("shion-has-ln")) return;
    if (code.querySelector(".shion-code-line")) return;
    const hasLanguage = /\blanguage-/.test(code.className);
    if (hasLanguage && !code.classList.contains("is-loaded")) {
      if (!this.retryTimers.has(code)) {
        let tries = 0;
        const tick = () => {
          tries++;
          if (!code.isConnected) {
            this.retryTimers.delete(code);
            return;
          }
          if (code.classList.contains("is-loaded")) {
            this.retryTimers.delete(code);
            this.processCode(code);
            return;
          }
          if (tries > 40) {
            this.retryTimers.delete(code);
            this.processCode(code);
            return;
          }
          const id2 = window.setTimeout(tick, 100);
          this.retryTimers.set(code, id2);
        };
        const id = window.setTimeout(tick, 100);
        this.retryTimers.set(code, id);
      }
      return;
    }
    if (!code.textContent || !code.textContent.trim()) return;
    this.wrapCodeBlock(code, pre);
  }
  wrapCodeBlock(code, pre) {
    const lines = [[]];
    const walk = (node, clsChain) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const parts = (node.textContent || "").split("\n");
        parts.forEach((part, idx) => {
          if (idx > 0) lines.push([]);
          if (part) lines[lines.length - 1].push({ text: part, cls: clsChain });
        });
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node;
      if (el.tagName === "BR") {
        lines.push([]);
        return;
      }
      const own = el.className && typeof el.className === "string" ? el.className : "";
      const next = own ? clsChain ? `${clsChain} ${own}` : own : clsChain;
      el.childNodes.forEach((child) => walk(child, next));
    };
    code.childNodes.forEach((child) => walk(child, ""));
    if (lines.length > 1 && lines[lines.length - 1].length === 0) lines.pop();
    if (lines.length === 0) return;
    const frag = document.createDocumentFragment();
    for (const tokens of lines) {
      const lineEl = document.createElement("span");
      lineEl.className = "shion-code-line";
      for (const token of tokens) {
        if (token.cls) {
          const span = document.createElement("span");
          span.className = token.cls;
          span.textContent = token.text;
          lineEl.appendChild(span);
        } else {
          lineEl.appendChild(document.createTextNode(token.text));
        }
      }
      frag.appendChild(lineEl);
    }
    code.replaceChildren(frag);
    const gutter = document.createElement("span");
    gutter.className = "shion-code-gutter";
    gutter.setAttribute("aria-hidden", "true");
    gutter.textContent = lines.map((_, i) => String(i + 1)).join("\n");
    pre.insertBefore(gutter, code);
    pre.classList.add("shion-has-ln");
  }
};
var ShionWriterPlugin = class extends import_obsidian4.Plugin {
  constructor() {
    super(...arguments);
    this.settings = { ...DEFAULT_SETTINGS };
    this.codeLineNumbers = null;
    this.scopeTimer = null;
    this.scopeObserver = null;
    this.fontRequestToken = 0;
  }
  async onload() {
    await this.loadSettings();
    this.registerMarkdownPostProcessor((el) => {
      normalizeCodeBlockLanguages(el);
    }, -50);
    this.registerMarkdownPostProcessor(createReadingPostProcessor(this));
    this.registerEditorExtension(createLivePreviewExtension(this));
    this.addSettingTab(new ShionSettingTab(this.app, this));
    this.addCommand({
      id: "toggle-shion-plain",
      name: "Toggle blog look (plain Obsidian style)",
      callback: () => {
        document.body.classList.toggle("shion-plain");
        this.refreshViews();
      }
    });
    await this.applyFontLink();
    this.applyBodyClasses();
    this.app.workspace.onLayoutReady(() => {
      this.startScopeObserver();
      this.codeLineNumbers = new CodeLineNumberManager(this);
      this.codeLineNumbers.start();
      this.refreshViews();
    });
    this.registerEvent(
      this.app.workspace.on("layout-change", () => this.scheduleScopes())
    );
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => this.scheduleScopes())
    );
  }
  onunload() {
    this.scopeObserver?.disconnect();
    this.scopeObserver = null;
    if (this.scopeTimer !== null) window.clearTimeout(this.scopeTimer);
    this.codeLineNumbers?.stop();
    this.codeLineNumbers = null;
    document.getElementById(FONT_STYLE_ID)?.remove();
    document.body.classList.remove("shion-no-line-numbers");
  }
  async loadSettings() {
    const data = await this.loadData();
    this.settings = { ...DEFAULT_SETTINGS, ...data || {} };
  }
  async saveSettings() {
    await this.saveData(this.settings);
    await this.applyFontLink();
    this.applyBodyClasses();
    this.refreshViews();
  }
  async applyFontLink() {
    const token = ++this.fontRequestToken;
    document.getElementById(FONT_STYLE_ID)?.remove();
    if (!this.settings.remoteFont) return;
    try {
      const res = await (0, import_obsidian4.requestUrl)({ url: SHION_FONT_URL, method: "GET" });
      if (token !== this.fontRequestToken) return;
      if (!this.settings.remoteFont) return;
      const style = document.createElement("style");
      style.id = FONT_STYLE_ID;
      style.textContent = inlineFontCss(res.text, SHION_FONT_URL);
      document.head.appendChild(style);
    } catch (err) {
      console.warn("[shion-writer] failed to load remote LXGW WenKai CSS", err);
    }
  }
  applyBodyClasses() {
    document.body.classList.toggle(
      "shion-no-line-numbers",
      !this.settings.readingLineNumbers
    );
  }
  startScopeObserver() {
    this.addScopeClasses(document);
    this.scopeObserver = new MutationObserver(() => this.scheduleScopes());
    this.scopeObserver.observe(document.body, {
      childList: true,
      subtree: true
    });
  }
  scheduleScopes() {
    if (this.scopeTimer !== null) return;
    this.scopeTimer = window.setTimeout(() => {
      this.scopeTimer = null;
      this.addScopeClasses(document);
    }, 50);
  }
  addScopeClasses(root) {
    root.querySelectorAll(
      ".markdown-preview-view, .markdown-source-view, .markdown-rendered"
    ).forEach((el) => el.classList.add("shion-doc"));
    this.codeLineNumbers?.schedule();
  }
  refreshViews() {
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof import_obsidian4.MarkdownView)) return;
      try {
        view.previewMode?.rerender?.(true);
      } catch {
      }
      try {
        const cm = view.editor?.cm;
        cm?.dispatch?.({ effects: shionRefreshEffect.of(null) });
      } catch {
      }
    });
    if (this.codeLineNumbers) this.codeLineNumbers.schedule();
    this.scheduleScopes();
  }
};
var ShionSettingTab = class extends import_obsidian4.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Shion Writer" });
    containerEl.createEl("p", {
      text: "Render hexo-theme-shion tag syntax and writing styles without changing documents. Open your vault at the blog's source/ directory so /images/... paths resolve."
    });
    new import_obsidian4.Setting(containerEl).setName("Render tags in reading view").setDesc("Render {% note %}, {% tabs %}, {% details %}, {% image %}, link cards and blockquotes.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.readingEnabled).onChange(async (value) => {
        this.plugin.settings.readingEnabled = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Render tags in Live Preview").setDesc("Master switch for tag rendering while editing. When off, all tag syntax is shown as plain source text.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.livePreviewEnabled).onChange(async (value) => {
        this.plugin.settings.livePreviewEnabled = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Live Preview: render note boxes").setDesc("Draw {% note %} blocks as styled boxes while editing. Off shows the raw markers and content as source text.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.livePreviewNotes).onChange(async (value) => {
        this.plugin.settings.livePreviewNotes = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Live Preview: render tabs / details / blockquote").setDesc("On (default) renders these as reading-view-style block widgets; clicking inside a block reveals raw markdown for editing. Off keeps the source text with styled markers.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.livePreviewBlocks).onChange(async (value) => {
        this.plugin.settings.livePreviewBlocks = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Live Preview: render image / link cards").setDesc("On (default) replaces {% image %} and link-card tags with reading-view-style widgets. Off keeps the source text with styled markers.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.livePreviewInline).onChange(async (value) => {
        this.plugin.settings.livePreviewInline = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Line numbers").setDesc("Show line numbers in code blocks (reading view + Live Preview).").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.readingLineNumbers).onChange(async (value) => {
        this.plugin.settings.readingLineNumbers = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Load LXGW WenKai from ZeoSeven").setDesc("Loads the same web font stylesheet as the blog. Turn off to use a locally installed font only.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.remoteFont).onChange(async (value) => {
        this.plugin.settings.remoteFont = value;
        await this.plugin.saveSettings();
      })
    );
  }
};
