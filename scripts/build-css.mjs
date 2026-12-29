#!/usr/bin/env node
/**
 * Build the Obsidian stylesheet from the blog theme's SCSS sources.
 *
 * 1. Compile only the writing-related partials of hexo-theme-shion.
 * 2. Rewrite selectors so every rule is scoped to `.shion-doc` (added by the
 *    plugin to Obsidian's reading / editor containers) and dark mode maps to
 *    Obsidian's `body.theme-dark` instead of the blog's `[data-theme='dark']`.
 * 3. Append the hand-written Obsidian adaptation layer.
 *
 * Outputs:
 *   dist/shion-writer/styles.css  (loaded automatically by the plugin)
 *   dist/shion-blog.css           (same CSS, usable as a standalone snippet)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sass from 'sass';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const THEME_SCSS = path.resolve(
  process.env.SHION_THEME_SCSS ||
    'D:/Project/Shionyori.github.io/themes/shion/src/scss',
);

const PARTIALS = [
  'variables',
  'typography',
  'post',
  'tag',
  'code',
  'content-elements',
  'katex',
];

const DARK_ATTR = /\[data-theme\s*=\s*(?:"dark"|'dark'|dark)\]/g;

function transformSelector(sel) {
  let s = sel.trim();
  if (!s) return null;

  DARK_ATTR.lastIndex = 0;
  if (DARK_ATTR.test(s)) {
    DARK_ATTR.lastIndex = 0;
    s = s.replace(DARK_ATTR, ' ').replace(/\s+/g, ' ').trim();
    s = s.replace(/^[>+~]\s*/, '');
    return s
      ? `body.theme-dark:not(.shion-plain) .shion-doc ${s}`
      : 'body.theme-dark:not(.shion-plain) .shion-doc';
  }

  // `.post-content::after` is the blog's article-end divider (between article
  // and copyright/nav). In Obsidian it would draw a gradient line at the
  // bottom of the whole document container, so drop it.
  if (/^\.(?:post|page)-content::after$/.test(s)) return null;

  // Document scope tokens used by the theme.
  s = s.replace(/:root/g, '.shion-doc');
  s = s.replace(/\.post-content\b/g, '.shion-doc');
  s = s.replace(/\.page-content\b/g, '.shion-doc');

  // Page-shell selectors have no meaning inside Obsidian.
  if (/^(html|body)\b/.test(s)) return null;

  if (s.includes('.shion-doc')) return `body:not(.shion-plain) ${s}`;
  return `body:not(.shion-plain) .shion-doc ${s}`;
}

function splitSelectors(selector) {
  let out = null;
  try {
    selectorParser((root) => {
      out = root.nodes.map((n) => n.toString());
    }).processSync(selector);
  } catch {
    // Fallback: postcss already parsed the selector as a string; a naive split
    // is enough for the few exotic selectors the parser might reject.
    out = selector.split(',').map((s) => s.trim());
  }
  return out || [];
}

function scopeCss(css) {
  const root = postcss.parse(css);
  root.walkRules((rule) => {
    if (
      rule.parent &&
      rule.parent.type === 'atrule' &&
      /keyframes/i.test(rule.parent.name)
    ) {
      return;
    }
    const next = new Set();
    for (const sel of splitSelectors(rule.selector)) {
      const t = transformSelector(sel);
      if (t) next.add(t);
    }
    if (next.size === 0) {
      rule.remove();
    } else {
      rule.selector = [...next].join(',\n');
    }
  });
  return root.toString();
}

function build() {
  const importSource = PARTIALS.map((p) => `@import '${p}';`).join('\n');
  const logger = sass.Logger && sass.Logger.silent ? sass.Logger.silent : undefined;
  const compiled = sass.compileString(importSource, {
    loadPaths: [THEME_SCSS],
    style: 'expanded',
    logger,
  });

  let themeCss = compiled.css;
  // @charset is only valid as the very first bytes; we prepend a header.
  themeCss = themeCss.replace(/^@charset\s+"[^"]*";\s*/, '');

  const scoped = scopeCss(themeCss);
  const overrides = fs.readFileSync(path.join(ROOT, 'src', 'obsidian-overrides.css'), 'utf8');

  const header = `/* ==========================================================================
 * Shion Writer — generated from hexo-theme-shion SCSS + Obsidian overrides.
 * Do not edit by hand: run \`npm run build:css\`.
 * Source theme: ${THEME_SCSS}
 * ========================================================================== */
`;

  const finalCss = `${header}/* ---------- theme layer (generated from SCSS) ---------- */\n${scoped}\n\n/* ---------- Obsidian adaptation layer ---------- */\n${overrides}\n`;

  const pluginDir = path.join(ROOT, 'dist', 'shion-writer');
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(path.join(pluginDir, 'styles.css'), finalCss, 'utf8');
  fs.writeFileSync(path.join(ROOT, 'dist', 'shion-blog.css'), finalCss, 'utf8');

  const rules = (finalCss.match(/\{/g) || []).length;
  console.log(
    `[build-css] wrote styles.css (${(finalCss.length / 1024).toFixed(1)} KB, ${rules} rule blocks)`,
  );
}

build();
