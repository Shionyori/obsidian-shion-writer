import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import postcss from 'postcss';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist', 'shion-writer');

test('dist artifacts exist and manifest is valid', () => {
  for (const file of ['manifest.json', 'main.js', 'styles.css', 'versions.json']) {
    assert.ok(fs.existsSync(path.join(DIST, file)), `${file} exists`);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
  assert.equal(manifest.id, 'shion-writer');
  assert.equal(manifest.version, '0.1.0');
  assert.ok(fs.statSync(path.join(DIST, 'main.js')).size > 5000);
  const bundle = fs.readFileSync(path.join(DIST, 'main.js'), 'utf8');
  assert.match(bundle, /registerMarkdownPostProcessor/);
  assert.match(bundle, /registerEditorExtension/);
  assert.match(bundle, /shion-tag-consumed/);
  assert.match(bundle, /require\("@codemirror\/view"\)/, 'codemirror stays external');
  assert.match(bundle, /require\("obsidian"\)/, 'obsidian stays external');
});

test('generated stylesheet is valid CSS, scoped, and carries theme + adaptation rules', () => {
  const css = fs.readFileSync(path.join(DIST, 'styles.css'), 'utf8');
  assert.ok(css.length > 50000);
  let root;
  assert.doesNotThrow(() => {
    root = postcss.parse(css);
  });

  // No blog-only selectors/attributes leak through.
  assert.equal(/\[data-theme/.test(css), false, 'blog data-theme selectors transformed');
  assert.equal(/\.post-content\b/.test(css), false, 'post-content transformed');
  assert.equal(
    /\.shion-doc::after/.test(css),
    false,
    'blog article-end divider must not attach to the document container',
  );
  assert.equal(/\.page-content\b/.test(css), false, 'page-content transformed');

  // Required tokens & scoped rules.
  const required = [
    '--color-primary: #6b82ba',
    '--color-surface: #fbfbfd',
    '--note-info-bg: #e8f0fa',
    '--syntax-keyword: #706dc8',
    'body:not(.shion-plain) .shion-doc',
    'body.theme-dark:not(.shion-plain) .shion-doc',
    '--font-text: var(--font-reading)',
    '--font-monospace: var(--font-code)',
    '--file-line-width: var(--content-max)',
    'body:not(.shion-plain) .shion-doc .note.note-info',
    'body:not(.shion-plain) .shion-doc .tag-details',
    'body:not(.shion-plain) .shion-doc .tabs .tab-btn',
    'body:not(.shion-plain) .shion-doc .tag-link-card',
    'body:not(.shion-plain) .shion-doc .katex-display',
    'body:not(.shion-plain) .shion-doc .shion-tag-consumed',
    'body:not(.shion-plain) .shion-doc .cm-line.shion-lp-note',
    'body:not(.shion-plain) .shion-doc .shion-lp-tag-source',
    'body:not(.shion-plain) .shion-doc .shion-code-gutter',
    'body:not(.shion-plain) .shion-doc .code-block-flair',
    'body:not(.shion-plain) .shion-doc .cm-def',
    'body:not(.shion-plain) .shion-doc .cm-bool',
    '--code-value: var(--syntax-number)',
    'body:not(.shion-plain) .markdown-preview-view.shion-doc .list-bullet',
    'body:not(.shion-plain) .shion-doc.markdown-rendered .token.keyword',
  ];
  for (const fragment of required) {
    assert.ok(css.includes(fragment), `missing CSS fragment: ${fragment}`);
  }

  // Dark palette overrides light palette variables.
  const darkBlock = css.slice(css.indexOf('body.theme-dark:not(.shion-plain) .shion-doc {'));
  assert.ok(darkBlock.includes('--color-bg: #1c1e28'));
  assert.ok(darkBlock.includes('--color-text: #e4e3e8'));

  // Typography metrics from the theme.
  assert.ok(css.includes('--font-size-reading: calc(var(--font-size-root) * 1.13)'));
  assert.ok(css.includes('--line-height-reading: 1.75'));
});

test('standalone snippet copy matches plugin stylesheet', () => {
  const a = fs.readFileSync(path.join(DIST, 'styles.css'), 'utf8');
  const b = fs.readFileSync(path.join(ROOT, 'dist', 'shion-blog.css'), 'utf8');
  assert.equal(a, b);
});

test('install script copies plugin into a vault and enables it on request', () => {
  const vault = path.join(ROOT, 'test-vault');
  fs.rmSync(vault, { recursive: true, force: true });
  fs.mkdirSync(path.join(vault, '.obsidian'), { recursive: true });
  execFileSync(process.execPath, [
    path.join(ROOT, 'scripts', 'install.mjs'),
    vault,
    '--enable',
  ]);
  const pluginDir = path.join(vault, '.obsidian', 'plugins', 'shion-writer');
  for (const file of ['manifest.json', 'main.js', 'styles.css']) {
    assert.ok(fs.existsSync(path.join(pluginDir, file)), `installed ${file}`);
  }
  const enabled = JSON.parse(
    fs.readFileSync(path.join(vault, '.obsidian', 'community-plugins.json'), 'utf8'),
  );
  assert.deepEqual(enabled, ['shion-writer']);
  // second install without --enable should not duplicate the entry
  const others = JSON.parse(
    fs.readFileSync(path.join(vault, '.obsidian', 'community-plugins.json'), 'utf8'),
  );
  assert.equal(others.filter((x) => x === 'shion-writer').length, 1);
  fs.rmSync(vault, { recursive: true, force: true });
});
