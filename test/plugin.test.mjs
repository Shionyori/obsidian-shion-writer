import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module from 'node:module';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');

// ── Mock Obsidian module ─────────────────────────────────────
class FakeComponent {
  constructor() {
    this._children = [];
  }
  addChild(child) {
    this._children.push(child);
    return child;
  }
  register() {}
  registerEvent() {}
}

class MarkdownRenderChild extends FakeComponent {
  constructor(containerEl) {
    super();
    this.containerEl = containerEl;
  }
}

let renderCalls = [];

function buildSimpleTable(lines, el) {
  const table = document.createElement('table');
  const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const head = splitRow(lines[0]);
  const thead = document.createElement('thead');
  const htr = document.createElement('tr');
  for (const c of head) { const th = document.createElement('th'); th.textContent = c; htr.appendChild(th); }
  thead.appendChild(htr);
  const tbody = document.createElement('tbody');
  for (const row of lines.slice(2)) {
    const tr = document.createElement('tr');
    for (const c of splitRow(row)) { const td = document.createElement('td'); td.textContent = c; tr.appendChild(td); }
    tbody.appendChild(tr);
  }
  table.append(thead, tbody);
  el.appendChild(table);
}

class MarkdownRenderer {
  static async render(_app, markdown, el, _sourcePath, _component) {
    renderCalls.push(markdown);
    const text = markdown.trim();
    if (!text) return;
    const paras = text.split(/\n{2,}/);
    for (const para of paras) {
      const lines = para.split('\n');
      if (lines.length >= 2 && lines[0].includes('|') && /^[\s|:\-]+$/.test(lines[1]) && lines[1].includes('-')) {
        buildSimpleTable(lines, el);
        continue;
      }
      const p = document.createElement('p');
      p.textContent = para.replace(/\*\*/g, '');
      el.appendChild(p);
    }
  }
}

class Plugin extends FakeComponent {
  constructor(app, manifest) {
    super();
    this.app = app;
    this.manifest = manifest;
    this._postProcessors = [];
    this._extensions = [];
    this._commands = [];
  }
  registerMarkdownPostProcessor(fn, sortOrder) {
    this._postProcessors.push({ fn, sortOrder });
    return fn;
  }
  registerEditorExtension(ext) {
    this._extensions.push(ext);
    return ext;
  }
  addSettingTab(tab) {
    this._settingTab = tab;
  }
  addCommand(cmd) {
    this._commands.push(cmd);
    return cmd;
  }
  async loadData() {
    return null;
  }
  async saveData() {}
}

class PluginSettingTab {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = document.createElement('div');
  }
}

class Setting {
  setName() {
    return this;
  }
  setDesc() {
    return this;
  }
  addToggle(cb) {
    const toggle = {
      setValue() {
        return this;
      },
      onChange(fn) {
        this.change = fn;
        return this;
      },
    };
    cb(toggle);
    return this;
  }
}

class MarkdownView {}
class TFile {
  constructor(filePath) {
    this.path = filePath;
    this.name = filePath.split('/').pop();
    this.basename = this.name.replace(/\.md$/, '');
    this.extension = 'md';
  }
}

const fakeObsidian = {
  Plugin,
  PluginSettingTab,
  Setting,
  MarkdownRenderChild,
  MarkdownRenderer,
  MarkdownView,
  TFile,
  requestUrl: async () => ({
    status: 200,
    text: '@font-face{font-family:"LXGW WenKai";src:url("./abc123.woff2") format("woff2");}',
  }),
  editorInfoField: { id: 'editor-info' },
  editorLivePreviewField: { id: 'live-preview' },
};

class FakeWidgetType {}
const fakeCmView = {
  Decoration: {
    none: {},
    line: () => ({ range: () => ({}) }),
    replace: () => ({ range: () => ({}) }),
    set: () => [],
  },
  DecorationSet: class {},
  EditorView: class {
    static decorations = { from: () => ({}) };
  },
  ViewPlugin: { fromClass: () => ({}) },
  ViewUpdate: class {},
  WidgetType: FakeWidgetType,
};
const fakeCmState = {
  StateEffect: { define: () => ({ of: (v) => ({ value: v }) }) },
  StateField: { define: (spec) => ({ spec }) },
  Range: class {},
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'obsidian') return fakeObsidian;
  if (request === '@codemirror/view') return fakeCmView;
  if (request === '@codemirror/state') return fakeCmState;
  return originalLoad.call(this, request, parent, isMain);
};

// The project package.json is type=module (so Node can import the TS sources
// directly in unit tests), while the plugin bundle is CommonJS for Obsidian.
// Copy it to a .cjs temp file so Node loads it as CJS.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shion-writer-test-'));
const bundleCopy = path.join(tmpDir, 'main.cjs');
fs.copyFileSync(path.join(ROOT, 'dist', 'shion-writer', 'main.js'), bundleCopy);
const bundle = require(bundleCopy);
const PluginClass = bundle.default || bundle;

// ── DOM env + app mock ───────────────────────────────────────
function installDom() {
  const dom = new JSDOM(
    `<!doctype html><html><body>
      <div id="preview" class="markdown-preview-view markdown-rendered">
        <div class="markdown-preview-sizer">
          <div class="markdown-preview-section" id="sections"></div>
        </div>
      </div>
      <div id="lp" class="markdown-source-view mod-cm6">
        <div class="cm-editor"><div class="cm-scroller"><div class="cm-sizer"><div class="cm-content" id="cm-content"></div></div></div></div>
      </div>
    </body></html>`,
    { url: 'http://localhost/', pretendToBeVisual: true },
  );
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.Node = dom.window.Node;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Element = dom.window.Element;
  globalThis.MutationObserver = dom.window.MutationObserver;
  globalThis.getComputedStyle = dom.window.getComputedStyle;

  const proto = dom.window.HTMLElement.prototype;
  proto.empty = function () {
    while (this.firstChild) this.removeChild(this.firstChild);
  };
  proto.addClass = function (...cls) {
    this.classList.add(...cls);
  };
  proto.removeClass = function (...cls) {
    this.classList.remove(...cls);
  };
  proto.toggleClass = function (cls, force) {
    this.classList.toggle(cls, force);
  };
  dom.window.require = (name) => require(name);
  proto.createEl = function (tag, opts = {}) {
    const el = document.createElement(tag);
    if (opts.text) el.textContent = opts.text;
    if (opts.cls) el.className = opts.cls;
    this.appendChild(el);
    return el;
  };
  return dom;
}

function makeApp(dom) {
  const files = [
    new TFile('images/posts/demo/cover.png'),
    new TFile('_posts/hexo-theme-shion配置指南.md'),
  ];
  const markdownFiles = files.filter((f) => f.path.endsWith('.md'));
  const byPath = new Map(files.map((f) => [f.path, f]));
  const readyCallbacks = [];
  const openedLinks = [];
  const app = {
    vault: {
      getAbstractFileByPath: (p) => byPath.get(p) || null,
      getFiles: () => files,
      getMarkdownFiles: () => markdownFiles,
      cachedRead: async (file) => {
        if (file.path.includes('配置指南')) {
          return '---\ntitle: hexo-theme-shion 配置指南\ndescription: 配置指南描述\ncover: /images/posts/demo/cover.png\n---\n\n正文第一段。\n';
        }
        return '正文';
      },
      getResourcePath: (file) => 'app://resource/' + file.path,
      adapter: {
        getResourcePath: (p) => 'app://resource/' + p,
        getBasePath: () => 'D:/Project/Shionyori.github.io/source/_posts',
        basePath: 'D:/Project/Shionyori.github.io/source/_posts',
        resourcePathPrefix: 'app://shion/',
      },
    },
    metadataCache: {
      getFirstLinkpathDest: () => null,
      getFileCache: (file) => ({
        frontmatter: {
          title: file.path.includes('配置指南') ? 'hexo-theme-shion配置指南' : file.basename,
          description: '配置指南描述',
          cover: '/images/posts/demo/cover.png',
        },
      }),
    },
    workspace: {
      onLayoutReady: (cb) => {
        readyCallbacks.push(cb);
      },
      on: () => ({}),
      iterateAllLeaves: () => {},
      openLinkText: (...args) => {
        openedLinks.push(args);
      },
    },
  };
  return { app, readyCallbacks, openedLinks };
}

async function boot({ runReady = true } = {}) {
  renderCalls = [];
  const dom = installDom();
  const { app, readyCallbacks, openedLinks } = makeApp(dom);
  const plugin = new PluginClass(app, { id: 'shion-writer', version: '0.1.0' });
  await plugin.onload();
  if (runReady) readyCallbacks.forEach((cb) => cb());
  const ppEntry = plugin._postProcessors.find((p) => p.sortOrder === undefined);
  const langEntry = plugin._postProcessors.find((p) => p.sortOrder === -50);
  const pp = ppEntry.fn;
  return {
    dom,
    app,
    plugin,
    pp,
    normalizeLangs: langEntry.fn,
    readyCallbacks,
    openedLinks,
    renderCalls: () => renderCalls,
  };
}

async function runSection(pp, { text, lineStart, lineEnd, sourcePath = '_posts/demo.md' }) {
  const el = document.createElement('div');
  document.getElementById('sections').appendChild(el);
  const addedChildren = [];
  const ctx = {
    sourcePath,
    addChild: (child) => addedChildren.push(child),
    // Obsidian's getSectionInfo returns 0-based line numbers (mdast line - 1).
    getSectionInfo: () => ({ text, lineStart: lineStart - 1, lineEnd: lineEnd - 1 }),
  };
  await pp(el, ctx);
  return { el, addedChildren };
}

const flush = (ms = 220) => new Promise((resolve) => setTimeout(resolve, ms));

// ── Registration / scope tests ───────────────────────────────
test('plugin loads, registers post processor + editor extension + command + settings', async () => {
  const { plugin, pp, dom } = await boot();
  try {
    assert.equal(typeof pp, 'function');
    assert.equal(plugin._extensions.length, 1);
    assert.ok(plugin._extensions[0].spec, 'uses a StateField extension (CM6 forbids block widgets from ViewPlugin)');
    assert.equal(plugin._commands.length, 1);
    assert.ok(plugin._settingTab);
    assert.equal(plugin.settings.livePreviewNotes, true);
    assert.equal(plugin.settings.livePreviewBlocks, true);
    assert.equal(plugin.settings.livePreviewInline, true);

    // font stylesheet injected as inline <style> (Obsidian CSP blocks remote <link>)
    const fontStyle = document.getElementById('shion-writer-font');
    assert.ok(fontStyle);
    assert.equal(fontStyle.tagName, 'STYLE');
    assert.match(fontStyle.textContent, /font-family:"LXGW WenKai"/);
    assert.ok(
      fontStyle.textContent.includes('url("https://fontsapi.zeoseven.com/292/main/abc123.woff2")'),
      'relative woff2 URLs resolved to the stylesheet origin',
    );

    // containers get the shion-doc scope class
    assert.ok(document.getElementById('preview').classList.contains('shion-doc'));
    assert.ok(document.getElementById('lp').classList.contains('shion-doc'));

    // plain toggle command flips body class
    const cmd = plugin._commands[0];
    cmd.callback();
    assert.ok(document.body.classList.contains('shion-plain'));
    cmd.callback();
    assert.ok(!document.body.classList.contains('shion-plain'));

    // turning the remote font off removes the style element
    plugin.settings.remoteFont = false;
    await plugin.saveSettings();
    assert.equal(document.getElementById('shion-writer-font'), null);

    // line number toggle drives body class
    plugin.settings.readingLineNumbers = false;
    await plugin.saveSettings();
    assert.ok(document.body.classList.contains('shion-no-line-numbers'));
    plugin.settings.readingLineNumbers = true;
    await plugin.saveSettings();
    assert.ok(!document.body.classList.contains('shion-no-line-numbers'));
  } finally {
    plugin.onunload();
    dom.window.close();
  }
});

// ── Reading view tests ───────────────────────────────────────
test('reading view: code fence language aliases are normalised for Prism (C++ -> cpp, asm -> nasm)', async () => {
  const { plugin, normalizeLangs, dom } = await boot();
  try {
    const root = document.createElement('div');
    root.innerHTML = `
      <pre><code class="language-C++">int main() {}</code></pre>
      <pre><code class="language-c++ language-none is-loaded">int main() {}</code></pre>
      <pre><code class="language-asm">mov eax, 1</code></pre>
      <pre><code class="language-C#">Console.WriteLine();</code></pre>
      <pre><code class="language-TypeScript">const x: number = 1;</code></pre>
      <pre><code class="language-cpp">int main() {}</code></pre>`;
    normalizeLangs(root);
    const codes = root.querySelectorAll('code');
    assert.equal(codes[0].className, 'language-cpp');
    assert.equal(codes[1].className, 'language-cpp');
    assert.equal(codes[1].classList.contains('is-loaded'), false, 'reset so Prism re-highlights');
    assert.equal(codes[1].classList.contains('language-none'), false);
    assert.equal(codes[2].className, 'language-nasm');
    assert.equal(codes[3].className, 'language-csharp');
    assert.equal(codes[4].className, 'language-TypeScript', 'word-only languages untouched');
    assert.equal(codes[5].className, 'language-cpp');

    // Every resulting class must be matchable by Prism's language regex.
    const prismRe = /(?:^|\s)lang(?:uage)?-([\w-]+)(?=\s|$)/i;
    for (const code of codes) {
      assert.ok(prismRe.test(code.className), `Prism can parse ${code.className}`);
    }
    assert.equal(prismRe.test('language-C++'), false, 'documents the original Prism failure');
  } finally {
    plugin.onunload();
    dom.window.close();
  }
});

test('reading view: note block renders in anchor section and hides body sections', async () => {
  const { plugin, pp, dom } = await boot();
  try {
    const text = [
      '{% note warning %}',
      '第一段 **重点**',
      '',
      '第二段继续',
      '{% endnote %}',
      '后文段落',
    ].join('\n');

    const anchor = await runSection(pp, { text, lineStart: 1, lineEnd: 1 });
    const note = anchor.el.querySelector('.note.note-warning');
    assert.ok(note, 'note box rendered');
    assert.equal(anchor.el.querySelectorAll('.note p').length, 2);
    assert.match(note.textContent, /第一段 重点/);
    assert.match(note.textContent, /第二段继续/);
    assert.equal(anchor.el.classList.contains('shion-tag-consumed'), false);

    for (const line of [2, 3, 4, 5]) {
      const inner = await runSection(pp, { text, lineStart: line, lineEnd: line });
      assert.ok(inner.el.classList.contains('shion-tag-consumed'), `line ${line} hidden`);
      // Must NOT be display:none — Obsidian's preview renderer measures
      // section heights from offsetTop, which is 0 for display:none elements
      // and corrupts the virtual scroller (causing scroll jumps).
      assert.notEqual(inner.el.style.display, 'none');
      assert.equal(inner.el.dataset.shionConsumed, '1');
    }

    const normal = await runSection(pp, { text, lineStart: 6, lineEnd: 6 });
    assert.equal(normal.el.classList.contains('shion-tag-consumed'), false);
    assert.equal(normal.el.children.length, 0, 'ordinary section left to Obsidian');
  } finally {
    plugin.onunload();
    dom.window.close();
  }
});

test('reading view: note variants, details, blockquote, tabs', async () => {
  const { plugin, pp, dom } = await boot();
  try {
    const variants = ['info', 'warning', 'success', 'danger'];
    for (const v of variants) {
      const text = `{% note ${v} %}\n内容\n{% endnote %}`;
      const { el } = await runSection(pp, { text, lineStart: 1, lineEnd: 1 });
      assert.ok(el.querySelector(`.note.note-${v}`), `variant ${v}`);
    }

    const detailsText = ['{% details "展开标题" %}', '隐藏内容', '{% enddetails %}'].join('\n');
    const detailsRes = await runSection(pp, { text: detailsText, lineStart: 1, lineEnd: 1 });
    const details = detailsRes.el.querySelector('details.tag-details');
    assert.ok(details);
    assert.equal(details.querySelector('summary').textContent, '展开标题');
    assert.match(details.querySelector('.tag-details-inner').textContent, /隐藏内容/);

    const quoteText = [
      '{% blockquote "杜甫" "茅屋为秋风所破歌" %}',
      '安得广厦千万间',
      '{% endblockquote %}',
    ].join('\n');
    const quoteRes = await runSection(pp, { text: quoteText, lineStart: 1, lineEnd: 1 });
    const quote = quoteRes.el.querySelector('blockquote.styled-blockquote');
    assert.ok(quote);
    assert.match(quote.textContent, /安得广厦千万间/);
    const footer = quote.querySelector('footer.blockquote-footer');
    assert.ok(footer, 'footer rendered after content');
    assert.equal(quote.lastElementChild, footer);
    assert.match(footer.textContent, /— 杜甫/);
    assert.equal(footer.querySelector('cite').textContent, '茅屋为秋风所破歌');

    const tabsText = [
      '{% tabs 1 %}',
      '<!-- tab 第一项 -->',
      '内容一',
      '<!-- tab 第二项 -->',
      '内容二',
      '{% endtabs %}',
    ].join('\n');
    const tabsRes = await runSection(pp, { text: tabsText, lineStart: 1, lineEnd: 1 });
    const tabs = tabsRes.el.querySelector('.tabs');
    assert.ok(tabs);
    const buttons = tabs.querySelectorAll('.tabs-header .tab-btn');
    const panels = tabs.querySelectorAll('.tabs-content .tab-panel');
    assert.equal(buttons.length, 2);
    assert.equal(panels.length, 2);
    assert.equal(buttons[0].textContent, '第一项');
    assert.ok(buttons[1].classList.contains('active'), 'active index from arg');
    assert.ok(panels[1].classList.contains('active'));
    assert.match(panels[0].textContent, /内容一/);
    assert.match(panels[1].textContent, /内容二/);

    buttons[0].dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    assert.ok(buttons[0].classList.contains('active'));
    assert.equal(buttons[1].classList.contains('active'), false);
    assert.ok(panels[0].classList.contains('active'));
    assert.equal(panels[1].classList.contains('active'), false);
  } finally {
    plugin.onunload();
    dom.window.close();
  }
});

test('reading view: image, linkCard, postLinkCard inline tags', async () => {
  const { plugin, pp, dom, openedLinks } = await boot();
  try {
    const imgText =
      '{% image src=/images/posts/demo/cover.png alt=演示 size="300 200" align=center caption="测试图" %}';
    const imgRes = await runSection(pp, { text: imgText, lineStart: 1, lineEnd: 1 });
    const figure = imgRes.el.querySelector('figure.image-figure');
    assert.ok(figure);
    assert.ok(figure.classList.contains('align-center'));
    const img = figure.querySelector('img');
    assert.equal(img.getAttribute('src'), 'app://resource/images/posts/demo/cover.png');
    assert.equal(img.getAttribute('alt'), '演示');
    assert.equal(img.getAttribute('style'), 'width:300px;height:200px');
    assert.equal(figure.querySelector('figcaption').textContent, '测试图');

    // Sibling /images path (vault opened at source/_posts): resolved via vault parent on disk.
    const siblingRes = await runSection(pp, {
      text: '{% image src=/images/posts/Powershell更新通知加载失败导致的崩溃/1.png alt=崩溃 %}',
      lineStart: 1,
      lineEnd: 1,
    });
    const siblingImg = siblingRes.el.querySelector('img');
    assert.ok(siblingImg);
    const siblingSrc = siblingImg.getAttribute('src');
    assert.ok(siblingSrc.startsWith('app://shion/D:/Project/Shionyori.github.io/source/images/posts/'), siblingSrc);
    assert.ok(decodeURIComponent(siblingSrc).endsWith('/1.png'));
    assert.equal(siblingImg.getAttribute('alt'), '崩溃');

    const missingSiblingRes = await runSection(pp, {
      text: '{% image src=/images/definitely-missing-file.png alt=x %}',
      lineStart: 1,
      lineEnd: 1,
    });
    assert.equal(
      missingSiblingRes.el.querySelector('img').getAttribute('src'),
      '/images/definitely-missing-file.png',
      'nonexistent sibling stays raw',
    );

    const cardText = '{% linkCard "Hexo" "https://hexo.io" "A fast blog" %}';
    const cardRes = await runSection(pp, { text: cardText, lineStart: 1, lineEnd: 1 });
    const card = cardRes.el.querySelector('a.tag-link-card');
    assert.ok(card);
    assert.equal(card.getAttribute('href'), 'https://hexo.io');
    assert.equal(card.getAttribute('target'), '_blank');
    assert.equal(card.querySelector('.link-card-title').textContent, 'Hexo');
    assert.equal(card.querySelector('.link-card-desc').textContent, 'A fast blog');
    assert.equal(card.querySelector('.link-card-url').textContent, 'https://hexo.io');

    const postText = '{% postLinkCard "hexo-theme-shion配置指南" %}';
    const postRes = await runSection(pp, { text: postText, lineStart: 1, lineEnd: 1 });
    const postCard = postRes.el.querySelector('a.tag-link-card.tag-post-card');
    assert.ok(postCard, 'post card rendered');
    assert.equal(postCard.querySelector('.link-card-title').textContent, 'hexo-theme-shion配置指南');
    assert.equal(postCard.querySelector('.link-card-desc').textContent, '配置指南描述');
    assert.equal(
      postCard.querySelector('.link-card-icon--cover img').getAttribute('src'),
      'app://resource/images/posts/demo/cover.png',
    );
    postCard.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    assert.equal(openedLinks.length, 1);
    assert.equal(openedLinks[0][0], '_posts/hexo-theme-shion配置指南.md');

    const missingRes = await runSection(pp, {
      text: '{% postLinkCard "不存在的文章" %}',
      lineStart: 1,
      lineEnd: 1,
    });
    assert.match(missingRes.el.textContent, /Post not found: 不存在的文章/);

    // Mixed inline tag in a paragraph keeps surrounding markdown text.
    const mixedText = '文字前 {% linkCard "A" "https://a.example" "desc" %} 文字后';
    const mixedRes = await runSection(pp, { text: mixedText, lineStart: 1, lineEnd: 1 });
    assert.match(mixedRes.el.textContent, /文字前/);
    assert.match(mixedRes.el.textContent, /文字后/);
    assert.ok(mixedRes.el.querySelector('a.tag-link-card'));
  } finally {
    plugin.onunload();
    dom.window.close();
  }
});

test('plain mode disables tag rendering as well as the blog styles', async () => {
  const { plugin, pp, dom } = await boot();
  try {
    document.body.classList.add('shion-plain');
    const text = ['{% note info %}', '内容', '{% endnote %}'].join('\n');
    const anchor = await runSection(pp, { text, lineStart: 1, lineEnd: 1 });
    assert.equal(anchor.el.querySelector('.note'), null);
    const middle = await runSection(pp, { text, lineStart: 2, lineEnd: 2 });
    assert.equal(middle.el.classList.contains('shion-tag-consumed'), false);
    document.body.classList.remove('shion-plain');
  } finally {
    plugin.onunload();
    dom.window.close();
  }
});

test('reading view: tags inside fenced code are left untouched', async () => {
  const { plugin, pp, dom } = await boot();
  try {
    const text = [
      '```njk',
      '{% note info %}',
      '示例内容',
      '{% endnote %}',
      '```',
      '{% note info %}',
      '真正提示',
      '{% endnote %}',
    ].join('\n');
    const codeSection = await runSection(pp, { text, lineStart: 2, lineEnd: 2 });
    assert.equal(codeSection.el.querySelector('.note'), null);
    assert.equal(codeSection.el.classList.contains('shion-tag-consumed'), false);

    const lastSection = await runSection(pp, { text, lineStart: 8, lineEnd: 8 });
    assert.ok(lastSection.el.classList.contains('shion-tag-consumed'));
    const anchor = await runSection(pp, { text, lineStart: 6, lineEnd: 6 });
    assert.ok(anchor.el.querySelector('.note.note-info'));
  } finally {
    plugin.onunload();
    dom.window.close();
  }
});

test('reading view: table glued to a paragraph line is normalized in memory', async () => {
  const { plugin, pp, dom, renderCalls: calls } = await boot();
  try {
    const text = [
      '符合 awaitable 的类就是没有任何成员变量的类，但它必须实现以下三个方法：',
      '| 方法 | 调用时机 |',
      '| --- | --- |',
      '| await_ready | 首先调用 |',
      '后文段落',
    ].join('\n');
    const res = await runSection(pp, { text, lineStart: 1, lineEnd: 4 });
    assert.ok(
      calls().some((md) => md.includes('三个方法：\n\n| 方法 | 调用时机 |')),
      'blank line inserted before table header',
    );
    const table = res.el.querySelector('table');
    assert.ok(table, 'table rendered through Obsidian renderer');
    assert.match(table.textContent, /await_ready/);
    // ordinary paragraph without a glued table is left untouched
    const plain = await runSection(pp, { text: '普通段落\n\n| a | b |\n| --- | --- |\n| 1 | 2 |', lineStart: 3, lineEnd: 5 });
    assert.equal(plain.el.children.length, 0);
  } finally {
    plugin.onunload();
    dom.window.close();
  }
});

// ── Code line numbers ────────────────────────────────────────
test('reading view code blocks get line-number gutter after Prism highlight', async () => {
  const { plugin, dom } = await boot();
  try {
    const preview = document.getElementById('preview');
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.className = 'language-js is-loaded';
    code.innerHTML =
      '<span class="token keyword">const</span> x = 1;\n<span class="token keyword">const</span> y = 2;';
    pre.appendChild(code);
    preview.appendChild(pre);

    await flush(250);
    assert.ok(pre.classList.contains('shion-has-ln'), 'wrapped after highlight');
    const gutter = pre.querySelector('.shion-code-gutter');
    assert.ok(gutter);
    assert.equal(gutter.textContent, '1\n2');
    const lines = code.querySelectorAll('.shion-code-line');
    assert.equal(lines.length, 2);
    assert.equal(lines[0].textContent, 'const x = 1;');
    assert.equal(lines[1].textContent, 'const y = 2;');
    assert.ok(code.querySelector('span.token.keyword'), 'token spans preserved');
    assert.equal(code.textContent.includes('1'), true);
  } finally {
    plugin.onunload();
    dom.window.close();
  }
});

test('reading view code block without language wraps immediately; delayed Prism load retries', async () => {
  const { plugin, dom } = await boot();
  try {
    const preview = document.getElementById('preview');

    // Plain block (no language class)
    const prePlain = document.createElement('pre');
    const codePlain = document.createElement('code');
    codePlain.textContent = 'line one\nline two\nline three';
    prePlain.appendChild(codePlain);
    preview.appendChild(prePlain);
    await flush(250);
    assert.ok(prePlain.classList.contains('shion-has-ln'));
    assert.equal(prePlain.querySelector('.shion-code-gutter').textContent, '1\n2\n3');

    // Language block that Prism highlights later
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.className = 'language-ts';
    code.textContent = 'let a = 1;\nlet b = 2;';
    pre.appendChild(code);
    preview.appendChild(pre);
    await flush(200);
    assert.equal(pre.classList.contains('shion-has-ln'), false, 'waits for Prism');
    code.classList.add('is-loaded');
    await flush(450);
    assert.ok(pre.classList.contains('shion-has-ln'), 'wrapped after load');
    assert.equal(pre.querySelector('.shion-code-gutter').textContent, '1\n2');
  } finally {
    plugin.onunload();
    dom.window.close();
  }
});
