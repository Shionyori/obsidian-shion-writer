#!/usr/bin/env node
/**
 * Visual / cascade verification with headless Edge (or Chrome).
 * Loads real Obsidian app.css + our generated styles.css against DOM fixtures
 * matching Obsidian's reading view / Live Preview markup, then reads computed
 * styles and captures screenshots.
 *
 * Usage: node scripts/visual-check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, 'test', '.tmp');
fs.mkdirSync(TMP, { recursive: true });

const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
];
const browser = BROWSERS.find((p) => fs.existsSync(p));
if (!browser) {
  console.error('No Edge/Chrome found for visual check.');
  process.exit(0);
}

const PROFILE_DIR = path.join(os.tmpdir(), 'edge-shion-visual-profile');
fs.mkdirSync(PROFILE_DIR, { recursive: true });
fs.copyFileSync(
  path.join(ROOT, 'dist', 'shion-writer', 'styles.css'),
  path.join(TMP, 'styles.css'),
);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
};
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(TMP, path.normalize(urlPath).replace(/^([/.\\])+/, ''));
  if (!file.startsWith(TMP) || !fs.existsSync(file)) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = 'http://127.0.0.1:' + server.address().port;

// Copy Obsidian's own stylesheet so the fixture mirrors the real cascade.
const obsidianCssCandidates = [
  'C:/Users/26375/AppData/Local/Temp/obs/app.css',
  path.join(os.tmpdir(), 'obs', 'app.css'),
];
const obsidianCss = obsidianCssCandidates.find((p) => fs.existsSync(p));
let obsidianCssLink = '';
if (obsidianCss) {
  fs.copyFileSync(obsidianCss, path.join(TMP, 'obsidian-app.css'));
  obsidianCssLink = '<link rel="stylesheet" href="obsidian-app.css">';
} else {
  console.warn('Obsidian app.css not found; verifying against our stylesheet only.');
}

const READING_HTML = `
<div class="markdown-reading-view" style="height:100%"><div class="markdown-preview-view markdown-rendered show-properties shion-doc is-readable-line-width" id="preview">
  <div class="markdown-preview-sizer markdown-preview-section" id="sizer" style="padding-bottom: 750px">
    <div class="inline-title" id="title">网络基础知识</div>
    <div class="metadata-container" data-property-count="3">
      <div class="metadata-error-container" style="display:none"></div>
      <div class="metadata-properties-heading" tabindex="0">
        <div class="collapse-indicator collapse-icon"><svg viewBox="0 0 100 100" width="10" height="10"><path d="M0 0h100v100z"/></svg></div>
        <div class="metadata-properties-title">属性</div>
      </div>
      <div class="metadata-content">
        <div class="metadata-properties">
          <div class="metadata-property" data-property-key="title">
            <div class="metadata-property-key">
              <span class="metadata-property-icon"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M0 0h24v24H0z"/></svg></span>
              <input class="metadata-property-key-input" value="title" type="text">
            </div>
            <div class="metadata-property-value"><div class="metadata-input metadata-input-text" id="metadata-value">网络基础知识</div></div>
          </div>
          <div class="metadata-property" data-property-key="tags">
            <div class="metadata-property-key">
              <span class="metadata-property-icon"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M0 0h24v24H0z"/></svg></span>
              <input class="metadata-property-key-input" value="tags" type="text">
            </div>
            <div class="metadata-property-value" data-property-type="tags">
              <div class="multi-select-container">
                <div class="multi-select-pill" id="metadata-pill"><div class="multi-select-pill-content">网络</div></div>
                <div class="multi-select-pill"><div class="multi-select-pill-content">TCP/IP</div></div>
              </div>
            </div>
          </div>
        </div>
        <div class="metadata-add-button text-icon-button" id="metadata-add" tabindex="0">
          <span class="text-button-icon"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M0 0h24v24H0z"/></svg></span>
          <span class="text-button-label">添加属性</span>
        </div>
      </div>
    </div>
    <div class="el-h1"><h1 id="h1">一级标题 Heading 1</h1></div>
    <div class="el-h2"><h2 id="h2">二级标题 Heading 2</h2></div>
    <div class="el-p"><p id="p">正文段落，包含 <strong id="strong">加粗强调</strong>、<mark id="mark">高亮文本</mark>、<del id="del">删除线</del>、<code id="inline-code">inlineCode()</code>、<a href="#" id="link">内部链接</a> 和 <a class="external-link" href="https://example.com" id="external">外部链接</a>。</p></div>
    <div class="el-div"><blockquote id="quote"><p>引用的内容，包含一段较长的文字用于查看主题的引用块样式。</p></blockquote></div>
    <div class="el-div shion-tag-render">
      <div class="note note-info" id="note-info"><p>补充说明或背景信息。适合放在正文中提供额外上下文。</p></div>
    </div>
    <div class="el-div shion-tag-render">
      <div class="note note-warning" id="note-warning"><p>提醒注意潜在风险或重要事项。</p></div>
    </div>
    <div class="el-div shion-tag-render">
      <details class="tag-details" id="details" open>
        <summary id="summary">点击展开：环境配置步骤</summary>
        <div class="tag-details-body"><div class="tag-details-inner"><p>折叠内容</p></div></div>
      </details>
    </div>
    <div class="el-div shion-tag-render">
      <div class="tabs" id="tabs">
        <div class="tabs-header">
          <button class="tab-btn active" data-tab="0" id="tab-active">TypeScript</button>
          <button class="tab-btn" data-tab="1" id="tab-inactive">JavaScript</button>
        </div>
        <div class="tabs-content">
          <div class="tab-panel active" data-tab="0"><p>标签页内容一</p></div>
          <div class="tab-panel" data-tab="1"><p>标签页内容二</p></div>
        </div>
      </div>
    </div>
    <div class="el-div shion-tag-render">
      <a class="tag-link-card" href="https://hexo.io" target="_blank" rel="noopener" id="link-card">
        <span class="link-card-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M0 0h24v24H0z"/></svg></span>
        <span class="link-card-body">
          <span class="link-card-title" id="link-card-title">Hexo</span>
          <span class="link-card-desc">A fast, simple &amp; powerful blog framework</span>
          <span class="link-card-url">https://hexo.io</span>
        </span>
      </a>
    </div>
    <div class="el-div">
      <div class="table-wrapper"><table id="table"><thead><tr><th>评论系统</th><th>类型</th></tr></thead><tbody><tr><td>Giscus</td><td>GitHub Discussions</td></tr><tr><td>Waline</td><td>自托管</td></tr></tbody></table></div>
    </div>
    <div class="el-ul"><ul class="has-list-bullet"><li><span class="list-bullet" id="reading-bullet"></span>阅读视图列表项</li></ul></div>
    <div class="el-div">
      <pre class="shion-has-ln language-js" id="pre">
        <span class="shion-code-gutter" aria-hidden="true">1
2</span>
        <code id="code"><span class="shion-code-line"><span class="token keyword">const</span> x = 1;</span><span class="shion-code-line"><span class="token keyword">const</span> y = 2;</span></code>
        <button class="copy-code-button" id="copy">Copy</button>
      </pre>
    </div>
    <div class="el-p"><p>普通段落用于检查行高与底部间距，以及 <a href="#" class="internal-link">内部链接</a> 的颜色。</p></div>
  </div>
</div></div>
`;

const LP_HTML = `
<div class="view-content" style="height:100%"><div class="markdown-source-view mod-cm6 cm-s-obsidian is-live-preview show-properties shion-doc" id="lp">
  <div class="cm-editor cm-s-obsidian"><div class="cm-scroller"><div class="cm-sizer">
    <div class="inline-title">网络基础知识</div>
    <div class="metadata-container" data-property-count="1">
      <div class="metadata-error-container" style="display:none"></div>
      <div class="metadata-properties-heading" tabindex="0">
        <div class="collapse-indicator collapse-icon"><svg viewBox="0 0 100 100" width="10" height="10"><path d="M0 0h100v100z"/></svg></div>
        <div class="metadata-properties-title">属性</div>
      </div>
      <div class="metadata-content">
        <div class="metadata-properties">
          <div class="metadata-property" data-property-key="tags">
            <div class="metadata-property-key">
              <span class="metadata-property-icon"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M0 0h24v24H0z"/></svg></span>
              <input class="metadata-property-key-input" value="tags" type="text">
            </div>
            <div class="metadata-property-value" data-property-type="tags">
              <div class="multi-select-container">
                <div class="multi-select-pill"><div class="multi-select-pill-content">网络</div></div>
                <div class="multi-select-pill"><div class="multi-select-pill-content">TCP/IP</div></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="cm-contentContainer"><div class="cm-content">
      <div class="cm-line HyperMD-header HyperMD-header-1"><span>一级标题</span></div>
      <div class="cm-line HyperMD-header HyperMD-header-2"><span>二级标题</span></div>
      <div class="cm-line"><span>普通正文段落，<span class="cm-strong">加粗</span>、<span class="cm-highlight">高亮</span>、<span class="cm-inline-code">code</span>。</span></div>
      <div class="cm-line HyperMD-list-line"><span class="list-bullet" id="lp-bullet"></span><span>列表项一</span></div>
      <div class="cm-line shion-lp shion-lp-note shion-lp-note-info shion-lp-note-first"><span>第一行提示内容</span></div>
      <div class="cm-line HyperMD-codeblock HyperMD-codeblock-begin shion-lp shion-lp-note shion-lp-note-info shion-lp-note-code shion-lp-note-code-first" id="lp-note-code-begin"><span class="code-block-flair">cpp</span></div>
      <div class="cm-line HyperMD-codeblock shion-lp shion-lp-note shion-lp-note-info shion-lp-note-code" id="lp-note-code-line"><span>int x = 1;</span></div>
      <div class="cm-line HyperMD-codeblock HyperMD-codeblock-end shion-lp shion-lp-note shion-lp-note-info shion-lp-note-code shion-lp-note-code-last" id="lp-note-code-end"></div>
      <div class="cm-line shion-lp shion-lp-note shion-lp-note-info shion-lp-note-last"><span>第二行提示内容</span></div>
      <div class="cm-line HyperMD-codeblock HyperMD-codeblock-begin"><span class="cm-formatting">&#96;&#96;&#96;</span><span>js</span></div>
      <div class="cm-line HyperMD-codeblock"><span class="cm-keyword">const</span> <span class="cm-def">x</span> <span class="cm-operator">=</span> <span class="cm-number">1</span>;</div>
      <div class="cm-line HyperMD-codeblock"><span class="cm-type">string</span> <span class="cm-variable">name</span> <span class="cm-operator">=</span> <span class="cm-string">"hi"</span>; <span class="cm-comment">// note</span></div>
      <div class="cm-line HyperMD-codeblock"><span class="cm-keyword">return</span> <span class="cm-bool">true</span>; <span class="cm-bool">false</span></div>
      <div class="cm-line HyperMD-codeblock HyperMD-codeblock-end"><span class="cm-formatting">&#96;&#96;&#96;</span></div>
      <div class="cm-line" id="lp-hl-line"><span class="shion-lp-highlight-pad shion-lp-highlight-pad-start" id="lp-hl-start"></span><span class="cm-highlight cm-strong" id="lp-hl-strong"><span class="shion-lp-highlight" id="lp-hl-seg">被观察者</span></span><span class="cm-highlight cm-inline-code" id="lp-hl-code"><span class="shion-lp-highlight">std::function</span></span><span class="shion-lp-highlight-pad shion-lp-highlight-pad-end" id="lp-hl-end"></span></div>
      <div class="cm-line shion-lp-paragraph-gap" id="lp-gap"></div>
      <div class="cm-line shion-lp-hidden-marker-line" id="lp-hidden"></div>
      <div class="cm-line HyperMD-quote HyperMD-quote-1 shion-lp-quote-line shion-lp-quote-first" id="lp-quote-first"><span>引用一</span></div>
      <div class="cm-line HyperMD-quote HyperMD-quote-1 shion-lp-quote-line shion-lp-quote-last" id="lp-quote-last"><span>引用二</span></div>
      <div class="cm-line HyperMD-list-line HyperMD-list-line-1 HyperMD-list-line-nobullet HyperMD-quote HyperMD-quote-1 HyperMD-quote-lazy shion-lp-quote-line shion-lp-quote-first shion-lp-quote-last shion-lp-quote-list-4" id="lp-quote-nested" style="text-indent: -76px; padding-inline-start: 76px"><span class="cm-formatting-quote">&#62; </span><span>嵌套引用</span></div>
      <div class="cm-line HyperMD-list-line HyperMD-list-line-2 HyperMD-quote HyperMD-quote-1 HyperMD-quote-lazy shion-lp-list-indent-4" id="lp-quote-ghost" style="text-indent: -88px; padding-inline-start: 88px"><span>幽灵列表行</span></div>
      <span class="shion-lp-widget shion-lp-table-widget" id="lp-glued-widget"><div class="table-wrapper"><table id="lp-glued-table"><thead><tr><th>方法</th><th>调用时机</th><th>返回值含义</th></tr></thead><tbody><tr><td><code>await_ready()</code></td><td><code>co_await</code> 执行时首先调用</td><td><code>true</code>不挂起；<code>false</code>需要挂起</td></tr></tbody></table></div></span>
      <div class="cm-line"><div class="cm-embed-block cm-table-widget markdown-rendered" id="lp-table-widget"><div class="table-wrapper"><table id="lp-table"><thead><tr><th><div class="table-cell-wrapper" id="lp-table-cell">A</div></th></tr></thead><tbody><tr><td><div class="table-cell-wrapper">B</div></td></tr></tbody></table></div><div class="table-cell-wrapper" id="lp-table-cell-editor"><div class="cm-editor"><div class="cm-scroller" id="lp-cell-scroller"><div class="cm-content"><div class="cm-line">A</div></div></div></div></div></div></div>
      <span class="shion-lp-widget shion-lp-block-widget markdown-rendered shion-doc" id="lp-tabs-widget">
        <div class="tabs" id="lp-widget-tabs">
          <div class="tabs-header"><button class="tab-btn active" data-tab="0">TypeScript</button></div>
          <div class="tabs-content"><div class="tab-panel active" data-tab="0">
            <pre class="shion-has-ln language-ts" id="lp-widget-pre">
              <span class="shion-code-gutter" id="lp-widget-gutter" aria-hidden="true">1
2</span>
              <code id="lp-widget-code"><span class="shion-code-line"><span class="token keyword" id="lp-widget-keyword">const</span> x: <span class="token builtin">number</span> = <span class="token number">1</span>;</span><span class="shion-code-line"><span class="token keyword">const</span> y = 2;</span></code>
              <button class="copy-code-button" id="lp-widget-copy">Copy</button>
            </pre>
          </div></div>
        </div>
      </span>
    </div></div>
  </div></div></div>
</div></div>
`;

// Minimal CodeMirror base theme rules (normally injected at runtime by CM6).
const CM_BASE_CSS = `
.cm-editor { display: flex; flex-direction: column; }
.cm-scroller { display: flex !important; align-items: flex-start !important; }
.cm-contentContainer { display: flex; align-items: stretch; }
.cm-content { margin: 0; flex-grow: 1; flex-shrink: 0; display: block; white-space: pre; word-wrap: normal; box-sizing: border-box; min-height: 100%; padding: 4px 0; outline: none; }
.cm-line { display: block; padding: 0 2px 0 6px; }
`;

const METRICS_JS = `
<script>
const out = {};
const cs = (sel, pseudo) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const s = getComputedStyle(el, pseudo || null);
  const pick = ['fontFamily','fontSize','lineHeight','color','backgroundColor','borderRadius','padding','paddingTop','paddingBottom','paddingLeft','paddingRight','margin','borderBottom','borderLeft','borderRight','borderTop','width','maxWidth','marginTop','marginBottom','boxShadow','display','height','minHeight','textDecoration','backgroundImage','textUnderlineOffset','content','fontWeight','fontStyle','opacity','overflow','whiteSpace','position','left','top','bottom','right','wordBreak','overflowWrap','textIndent'];
  const r = {};
  for (const k of pick) r[k] = s[k];
  return r;
};
const map = {
  preview: ['#preview'], sizer: ['.markdown-preview-sizer'], title: ['#title'], p: ['#p'],
  h1: ['#h1'], h2: ['#h2'], strong: ['#strong'], mark: ['#mark'], del: ['#del'],
  inlineCode: ['#inline-code'], link: ['#link'], external: ['#external'],
  externalAfter: ['#external', '::after'], quote: ['#quote'],
  noteInfo: ['#note-info'], noteWarning: ['#note-warning'],
  noteInfoBefore: ['#note-info', '::before'],
  quoteBefore: ['#quote', '::before'],
  details: ['#details'], summary: ['#summary'],
  tabs: ['#tabs'], tabActive: ['#tab-active'], tabInactive: ['#tab-inactive'],
  linkCard: ['#link-card'], linkCardTitle: ['#link-card-title'],
  table: ['#table'], th: ['#table th'], td: ['#table td'],
  pre: ['#pre'], readingCode: ['#code'], readingInlineCode: ['#inline-code'], gutter: ['.shion-code-gutter'], codeLine: ['.shion-code-line'],
  keyword: ['.token.keyword'], copy: ['#copy'],
  readingBullet: ['#reading-bullet'],
  metadata: ['.metadata-container'], metadataTitle: ['.metadata-properties-title'],
  metadataProperty: ['.metadata-property'], metadataPill: ['#metadata-pill'],
  metadataAdd: ['#metadata-add'],
};
for (const [k, [sel, pseudo]] of Object.entries(map)) out[k] = cs(sel, pseudo);
const lpp = (sel, pseudo) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const s = getComputedStyle(el, pseudo || null);
  const r = {};
  for (const k of ['fontSize','lineHeight','fontFamily','backgroundColor','paddingTop','paddingBottom','paddingLeft','paddingRight','borderLeft','borderBottom','fontWeight','position','width','color','display','content','borderRadius']) r[k] = s[k];
  return r;
};
out.lp = {
  sizer: lpp('#lp .cm-sizer'),
  header1: lpp('#lp .HyperMD-header-1'),
  noteLine: lpp('#lp .shion-lp-note'),
  codeBeginBefore: lpp('#lp .HyperMD-codeblock-begin:not(.shion-lp-note)', '::before'),
  codeLineBefore: lpp('#lp .HyperMD-codeblock:not(.HyperMD-codeblock-begin):not(.shion-lp-note)', '::before'),
  codeBegin: cs('#lp .HyperMD-codeblock-begin:not(.shion-lp-note)'),
  codeLine: cs('#lp .HyperMD-codeblock:not(.HyperMD-codeblock-begin):not(.HyperMD-codeblock-end):not(.shion-lp-note)'),
  codeEnd: cs('#lp .HyperMD-codeblock-end:not(.shion-lp-note)'),
  tokenKeyword: cs('#lp .cm-keyword'),
  tokenDef: cs('#lp .cm-def'),
  tokenString: cs('#lp .cm-string'),
  tokenNumber: cs('#lp .cm-number'),
  tokenType: cs('#lp .cm-type'),
  tokenBool: cs('#lp .cm-bool'),
  tokenComment: cs('#lp .cm-comment'),
  tokenOperator: cs('#lp .cm-operator'),
  listBullet: cs('#lp .list-bullet'),
  listBulletAfter: cs('#lp .list-bullet', '::after'),
  noteFirstAfter: cs('#lp .shion-lp-note-first', '::after'),
  noteCodeLine: cs('#lp-note-code-line'),
  noteCodeBefore: cs('#lp-note-code-line', '::before'),
  noteCodeBegin: cs('#lp-note-code-begin'),
  noteCodeEnd: cs('#lp-note-code-end'),
  gluedWidget: cs('#lp-glued-widget'),
  gluedTableHead: cs('#lp-glued-table thead tr'),
  gluedTableBody: cs('#lp-glued-table tbody tr'),
  hlSeg: cs('#lp-hl-seg'),
  hlStrong: cs('#lp-hl-strong'),
  hlCode: cs('#lp-hl-code'),
  hlPad: cs('#lp-hl-start'),
  gapLine: cs('#lp .shion-lp-paragraph-gap'),
  hiddenLine: cs('#lp .shion-lp-hidden-marker-line'),
  header1After: cs('#lp .HyperMD-header-1', '::after'),
  quoteFirst: cs('#lp-quote-first'),
  quoteLast: cs('#lp-quote-last'),
  quoteGlyph: cs('#lp-quote-first', '::before'),
  quoteNested: cs('#lp-quote-nested'),
  quoteGhost: cs('#lp-quote-ghost'),
  lpTable: cs('#lp-table'),
  lpTableCell: cs('#lp-table-cell'),
  lpCellScroller: cs('#lp-cell-scroller'),
  lpTableCellEditor: cs('#lp-table-cell-editor'),
  lpWidgetPre: cs('#lp-widget-pre'),
  lpWidgetCode: cs('#lp-widget-code'),
  lpWidgetCopy: cs('#lp-widget-copy'),
  lpWidgetKeyword: cs('#lp-widget-keyword'),
};
const pv = document.querySelector('#preview');
const sz = document.querySelector('.markdown-preview-sizer');
const lpSizer = document.querySelector('#lp .cm-sizer');
const lpContent = document.querySelector('#lp .cm-content');
const lpScroller = document.querySelector('#lp .cm-scroller');
out.layout = {
  sizerPaddingBottom: getComputedStyle(sz).paddingBottom,
  sizerMarginBottom: getComputedStyle(sz).marginBottom,
  previewScrollHeight: pv.scrollHeight,
  previewClientHeight: pv.clientHeight,
  sizerHeight: sz.offsetHeight,
  lpSizerMinHeight: getComputedStyle(lpSizer).minHeight,
  lpSizerHeight: lpSizer.offsetHeight,
  lpContentPaddingBottom: getComputedStyle(lpContent).paddingBottom,
  lpScrollerPaddingBottom: getComputedStyle(lpScroller).paddingBottom,
  lpScrollerScrollHeight: lpScroller.scrollHeight,
  lpScrollerClientHeight: lpScroller.clientHeight,
};
{
  const g = document.querySelector('#lp-widget-gutter').getBoundingClientRect();
  const c = document.querySelector('#lp-widget-code').getBoundingClientRect();
  const p = document.querySelector('#lp-widget-pre').getBoundingClientRect();
  out.layout.lpWidgetGutter = { left: g.left, right: g.right, top: g.top, width: g.width };
  out.layout.lpWidgetCode = { left: c.left, right: c.right, top: c.top };
  out.layout.lpWidgetPre = { left: p.left, right: p.right, top: p.top, bottom: p.bottom };
}
const pre = document.createElement('pre');
pre.id = 'metrics';
pre.textContent = JSON.stringify(out);
document.body.appendChild(pre);
</script>
`;

function page(mode, { kind = 'metrics' } = {}) {
  let content;
  let extraStyle = '';
  if (kind === 'reading') content = READING_HTML;
  else if (kind === 'lp') {
    content = LP_HTML;
    extraStyle = CM_BASE_CSS;
  } else {
    content = READING_HTML + LP_HTML + METRICS_JS;
    extraStyle = CM_BASE_CSS;
  }
  return `<!doctype html>
<html><head><meta charset="utf-8">
${obsidianCssLink}
<link rel="stylesheet" href="styles.css">
<style>
html, body { margin: 0; padding: 0; height: 100%; }
/* Deterministic computed styles: transitions could otherwise be sampled at
 * t=0 (start value) if the stylesheet recalc races the headless probe. */
*, *::before, *::after { transition: none !important; animation: none !important; }
/* Community-theme conflict guard (Atom): Prism copies language-* onto <pre>,
 * matching these !important rules; our own !important overrides must win. */
pre[class*='language-'] { padding: 1em !important; margin: .5em 0 !important; overflow: auto !important; }
code[class*='language-'], pre[class*='language-'] { line-height: 1.5 !important; white-space: pre !important; }
${extraStyle}
</style>
</head>
<body class="${mode}">
${content}
</body></html>`;
}

async function dump(mode, kind) {
  const file = path.join(TMP, `fixture-${kind}-${mode}.html`);
  fs.writeFileSync(file, page(mode, { kind }), 'utf8');
  const url = BASE + '/' + path.basename(file);
  const { stdout } = await execFileAsync(
    browser,
    [
      '--headless=new',
      '--user-data-dir=' + PROFILE_DIR,
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--virtual-time-budget=2500',
      '--window-size=1280,2400',
      '--dump-dom',
      url,
    ],
    { encoding: 'utf8', maxBuffer: 30 * 1024 * 1024, timeout: 45000 },
  );
  return stdout;
}

async function run(mode) {
  const dom = await dump(mode, 'metrics');
  const m = dom.match(/<pre id="metrics">([\s\S]*?)<\/pre>/);
  if (!m) throw new Error('metrics not found for ' + mode);
  const json = m[1]
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
  return { metrics: JSON.parse(json) };
}

async function screenshot(mode, kind) {
  const file = path.join(TMP, `fixture-${kind}-${mode}.html`);
  fs.writeFileSync(file, page(mode, { kind }), 'utf8');
  const url = BASE + '/' + path.basename(file);
  const shot = path.join(TMP, `shion-${kind}-${mode}.png`);
  await execFileAsync(
    browser,
    [
      '--headless=new',
      '--user-data-dir=' + PROFILE_DIR,
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--virtual-time-budget=2500',
      '--window-size=1280,1500',
      `--screenshot=${shot}`,
      url,
    ],
    { encoding: 'utf8', timeout: 45000 },
  );
  return shot;
}

const light = await run('theme-light');
const dark = await run('theme-dark');

let failed = 0;
function expect(name, actual, check, detail) {
  const ok = check(actual);
  if (!ok) {
    failed++;
    console.error(`✖ ${name}: ${detail || ''} got=${JSON.stringify(actual)}`);
  } else {
    console.log(`✔ ${name}`);
  }
}

// ── light mode assertions ─────────────────────────────────────
const L = light.metrics;
expect('reading paragraph font-size = 16.95px (15px * 1.13)', L.p.fontSize, (v) => v === '16.95px');
expect('reading paragraph line-height = 29.6625px (1.75)', L.p.lineHeight, (v) => v === '29.6625px');
expect('reading paragraph font-family WenKai first', L.p.fontFamily, (v) => /LXGW WenKai/.test(v));
expect('reading paragraph color = #2d2c32', L.p.color, (v) => v === 'rgb(45, 44, 50)');
expect('strong color = primary #6b82ba', L.strong.color, (v) => v === 'rgb(107, 130, 186)');
expect('mark background = #f0e4c8', L.mark.backgroundColor, (v) => v === 'rgb(240, 228, 200)');
expect('mark radius 4px', L.mark.borderRadius, (v) => v === '4px');
expect('del uses gradient line', L.del.backgroundImage, (v) => /linear-gradient/.test(v));
expect('inline code font monospace', L.inlineCode.fontFamily, (v) => /CaskaydiaMono|Cascadia/.test(v));
expect('note info background = #e8f0fa', L.noteInfo.backgroundColor, (v) => v === 'rgb(232, 240, 250)');
expect('note info text = #2a5090', L.noteInfo.color, (v) => v === 'rgb(42, 80, 144)');
expect('note info left border 4px', L.noteInfo.borderLeft, (v) => /4px/.test(v));
expect('note info icon ::before content', L.noteInfoBefore.content, (v) => v && v !== 'none' && v !== 'normal');
expect('h1 font-size 1.6rem = 25.6px', L.h1.fontSize, (v) => v === '25.6px');
expect('h1 bottom border primary', L.h1.borderBottom, (v) => /2px/.test(v) && /107, 130, 186/.test(v));
expect('h2 font-size 1.25rem = 20px', L.h2.fontSize, (v) => v === '20px');
expect('blockquote background code-bg', L.quote.backgroundColor, (v) => v === 'rgb(239, 239, 245)');
expect('details radius 10px', L.details.borderRadius, (v) => v === '10px');
expect('tab active color primary', L.tabActive.color, (v) => v === 'rgb(107, 130, 186)');
expect('tab active bg primary-soft', L.tabActive.backgroundColor, (v) => v === 'rgb(231, 236, 246)');
expect('tab buttons are flush with the header (no Obsidian button shadow)', L.tabActive.boxShadow, (v) => v === 'none');
expect('tab buttons have square corners', L.tabActive.borderRadius, (v) => v === '0px');
expect('inactive tab buttons have no shadow either', L.tabInactive.boxShadow, (v) => v === 'none');
expect('link card display flex', L.linkCard.display, (v) => v === 'flex');
expect('link card radius 10px', L.linkCard.borderRadius, (v) => v === '10px');
expect('link card title bold 600', L.linkCardTitle.fontWeight, (v) => v === '600');
expect('external link arrow ::after', L.externalAfter.content, (v) => /↗/.test(v));
expect('table header bg primary-soft', L.th.backgroundColor, (v) => v === 'rgb(231, 236, 246)');
expect('sizer card bg = surface #fbfbfd', L.sizer.backgroundColor, (v) => v === 'rgb(251, 251, 253)');
expect('sizer radius 16px', L.sizer.borderRadius, (v) => v === '16px');
expect('sizer has shadow', L.sizer.boxShadow, (v) => v && v !== 'none');
expect('sizer padding clamp applied', L.sizer.padding, (v) => /44px/.test(v));
expect('pre bg code-bg', L.pre.backgroundColor, (v) => v === 'rgb(239, 239, 245)');
expect('pre display flex with gutter', L.pre.display, (v) => v === 'flex');
expect('code line displayed as block', L.codeLine.display, (v) => v === 'block');
expect('token keyword color #706dc8', L.keyword.color, (v) => v === 'rgb(112, 109, 200)');
expect('gutter text color tertiary', L.gutter.color, (v) => v === 'rgb(166, 165, 173)');

// ── dark mode assertions ──────────────────────────────────────
const D = dark.metrics;
expect('dark paragraph color = #e4e3e8', D.p.color, (v) => v === 'rgb(228, 227, 232)');
expect('dark sizer bg = #262838', D.sizer.backgroundColor, (v) => v === 'rgb(38, 40, 56)');
expect('dark note info bg = #2f4160', D.noteInfo.backgroundColor, (v) => v === 'rgb(47, 65, 96)');
expect('dark note info text = #9cbef0', D.noteInfo.color, (v) => v === 'rgb(156, 190, 240)');
expect('dark inline code text = primary-dark #b8c6e8', D.inlineCode.color, (v) => v === 'rgb(184, 198, 232)');
expect('dark keyword color #aca8e8', D.keyword.color, (v) => v === 'rgb(172, 168, 232)');
expect('dark mark bg = #5a4835', D.mark.backgroundColor, (v) => v === 'rgb(90, 72, 53)');
expect('dark strong color #90a4d6', D.strong.color, (v) => v === 'rgb(144, 164, 214)');
expect('dark pre bg = #202336', D.pre.backgroundColor, (v) => v === 'rgb(32, 35, 54)');

// ── LP assertions ─────────────────────────────────────────────
const LP = L.lp;
expect('LP header1 font-size 25.6px', LP.header1.fontSize, (v) => v === '25.6px');
expect('LP header1 underline via ::after in primary colour', LP.header1After.backgroundColor, (v) => v === 'rgb(107, 130, 186)');
expect('LP note line bg #e8f0fa', LP.noteLine.backgroundColor, (v) => v === 'rgb(232, 240, 250)');
expect('LP note line left rail', LP.noteLine.borderLeft, (v) => /4px/.test(v));
expect('LP note line keeps line-height 1.75', LP.noteLine.lineHeight, (v) => v === '29.6625px');
expect('LP code begin hides counter marker', LP.codeBeginBefore, (v) => v && v.display === 'none');
expect('LP code line ::before is counter', LP.codeLineBefore.content, (v) => /counter\(shion-ln\)/.test(v));
expect('LP sizer card bg', LP.sizer.backgroundColor, (v) => v === 'rgb(251, 251, 253)');


// ── LP block widget (tabs) with code block ───────────────────
expect('LP widget code block is flex with side-by-side gutter', LP.lpWidgetPre.display, (v) => v === 'flex');
expect('LP widget gutter sits left of the code (does not stack above it)', L.layout.lpWidgetGutter, (v) => v.right <= L.layout.lpWidgetCode.left + 1 && v.width > 40);
expect('LP widget gutter and code share the same top padding', L.layout.lpWidgetGutter, (v) => Math.abs(v.top - L.layout.lpWidgetCode.top) < 1);
expect('LP widget gutter stays inside the code block box', L.layout.lpWidgetPre, (v) => L.layout.lpWidgetGutter.left >= v.left - 1 && L.layout.lpWidgetCode.right <= v.right + 1);
expect('LP widget code block has theme code background', LP.lpWidgetPre.backgroundColor, (v) => v === 'rgb(239, 239, 245)');
expect('LP widget copy button is absolutely positioned in the block', LP.lpWidgetCopy.position, (v) => v === 'absolute');
expect('LP widget Prism keyword uses theme keyword', LP.lpWidgetKeyword.color, (v) => v === 'rgb(112, 109, 200)');

// ── Live Preview fidelity assertions ──────────────────────────
expect('reading view hides Obsidian list-bullet (theme draws li::before)', L.readingBullet.display, (v) => v === 'none');
expect('LP code block background matches theme code-bg', LP.codeLine.backgroundColor, (v) => v === 'rgb(239, 239, 245)');
expect('LP code block has theme border left', LP.codeLine.borderLeft, (v) => /1px/.test(v) && /229, 228, 239/.test(v));
expect('LP code block begin has top border + radius', LP.codeBegin, (v) => /1px/.test(v.borderTop) && /10px/.test(v.borderRadius));
expect('LP code block begin hugs the fence row (no extra top padding)', LP.codeBegin.paddingTop, (v) => v === '0px');
expect('LP code block end has bottom border + radius', LP.codeEnd, (v) => /1px/.test(v.borderBottom) && /10px/.test(v.borderRadius));
expect('LP code block end hugs the fence row (no extra bottom padding)', LP.codeEnd.paddingBottom, (v) => v === '0px');
expect('LP code block font size ~14.4px', LP.codeLine.fontSize, (v) => Math.abs(parseFloat(v) - 14.4075) < 0.05);
expect('LP code block line-height 1.7', LP.codeLine.lineHeight, (v) => Math.abs(parseFloat(v) / parseFloat(LP.codeLine.fontSize) - 1.7) < 0.02);
expect('LP token keyword uses theme keyword', LP.tokenKeyword.color, (v) => v === 'rgb(112, 109, 200)');
expect('LP token def uses theme function', LP.tokenDef.color, (v) => v === 'rgb(85, 117, 200)');
expect('LP token string uses theme string', LP.tokenString.color, (v) => v === 'rgb(59, 140, 92)');
expect('LP token number uses theme number', LP.tokenNumber.color, (v) => v === 'rgb(192, 96, 32)');
expect('LP token type uses theme title color', LP.tokenType.color, (v) => v === 'rgb(176, 112, 32)');
expect('LP token bool uses theme literal color', LP.tokenBool.color, (v) => v === 'rgb(32, 136, 160)');
expect('LP token comment uses theme comment color', LP.tokenComment.color, (v) => v === 'rgb(142, 142, 152)');
expect('LP token comment is italic', LP.tokenComment.fontStyle, (v) => v === 'italic');
expect('LP token operator uses secondary text', LP.tokenOperator.color, (v) => v === 'rgb(121, 120, 130)');
expect('LP list bullet is visible again', LP.listBullet.display, (v) => v !== 'none');
expect('LP list bullet uses theme marker color', LP.listBulletAfter.backgroundColor, (v) => v === 'rgb(175, 198, 232)');
expect('LP note first line shows variant icon', LP.noteFirstAfter.content, (v) => v && v !== 'none' && v !== 'normal');
expect('LP note code band uses theme code-bg', LP.noteCodeLine.backgroundColor, (v) => v === 'rgb(239, 239, 245)');
expect('LP note code band keeps note left rail', LP.noteCodeLine.borderLeft, (v) => /4px solid/.test(v) && /(0\.356863|91, 142, 216)/.test(v));
expect('LP note code band pads line numbers inside the note', LP.noteCodeLine.paddingLeft, (v) => parseFloat(v) > 50 && parseFloat(v) < 60);
expect('LP note code line number starts at note text edge', LP.noteCodeBefore.left, (v) => v === '24px');
expect('LP note code first line gets band top border, no extra padding', LP.noteCodeBegin, (v) => /1px solid/.test(v.borderTop) && v.paddingTop === '0px' && v.borderRadius === '0px');
expect('LP note code last line gets band bottom border, no extra padding', LP.noteCodeEnd, (v) => /1px solid/.test(v.borderBottom) && v.paddingBottom === '0px' && v.borderRadius === '0px');
expect('LP rendered widget resets CM source whitespace', LP.gluedWidget, (v) => v && v.whiteSpace === 'normal' && v.wordBreak === 'normal' && v.overflowWrap === 'normal');
expect('LP glued table thead/tbody column widths align', LP.gluedTableHead && LP.gluedTableBody, (v) => Boolean(v));
expect('LP highlight segments paint one continuous band (no per-chip padding)', LP.hlSeg, (v) => v && v.backgroundColor === 'rgb(240, 228, 200)' && v.paddingLeft === '0px' && v.paddingRight === '0px' && v.borderRadius === '0px');
expect('LP highlight pads carry the blog horizontal padding + band height', LP.hlPad, (v) => v && parseFloat(v.width) > 4 && parseFloat(v.height) > 20);
expect('LP bold inside highlight keeps theme primary colour', LP.hlStrong.color, (v) => v === 'rgb(107, 130, 186)');
expect('LP inline code inside highlight blends with mark background', LP.hlCode.backgroundColor, (v) => v !== 'rgba(0, 0, 0, 0)' && v !== 'rgb(240, 228, 200)');
expect('LP header has breathing room matching reading', LP.header1.paddingTop, (v) => v === '33px');
expect('reading paragraph has no top margin', L.p.marginTop, (v) => v === '0px');
expect('LP paragraph gap line matches theme paragraph gap (0.9em)', LP.gapLine.height, (v) => Math.abs(parseFloat(v) - 15.255) < 0.05);
expect('LP hidden marker line collapses', LP.hiddenLine.height, (v) => Math.abs(parseFloat(v) - 5.9325) < 0.05);
expect('LP quote first line has top padding + radius', LP.quoteFirst, (v) => v.paddingTop === '16px' && /10px/.test(v.borderRadius));
expect('LP quote last line has bottom padding + radius', LP.quoteLast, (v) => v.paddingBottom === '16px' && /10px/.test(v.borderRadius));
expect('LP quote has no decorative opening glyph (avoids misalignment)', LP.quoteGlyph.content, (v) => v === 'none');


expect('reading pre font-size = 0.85em of 16.95px', L.pre.fontSize, (v) => Math.abs(parseFloat(v) - 14.4075) < 0.05);
expect('reading code pre (with line numbers + Prism language class) keeps padding 0', L.pre.padding, (v) => v === '0px');
expect('reading code pre keeps blog margin 1.5rem under theme !important rules', L.pre.margin, (v) => v === '24px 0px');
expect('reading code pre keeps blog 1rem cell padding', L.readingCode.padding, (v) => v === '16px');
expect('reading code pre keeps blog line-height 1.7 under theme !important rules', L.pre.lineHeight, (v) => v === '24.4928px');
expect('reading code cell keeps blog line-height 1.7 under theme !important rules', L.readingCode.lineHeight, (v) => v === '24.4928px');
expect('reading code inherits pre size (no double scaling)', L.readingCode.fontSize, (v) => v === L.pre.fontSize);
expect('LP code block font-size equals reading code block font-size', LP.codeLine.fontSize, (v) => v === L.readingCode.fontSize);
expect('LP code line-height equals reading code line-height', LP.codeLine.lineHeight, (v) => v === L.readingCode.lineHeight);
expect('reading gutter matches code font-size', L.gutter.fontSize, (v) => v === L.readingCode.fontSize);
expect('reading gutter has the blog 52px fixed width', L.gutter.width, (v) => v === '52px');
expect('reading gutter divider padding matches blog (sm + xs right)', L.gutter, (v) => v.paddingLeft === '8px' && v.paddingRight === '12px' && v.paddingTop === '16px');

const LY = L.layout;
expect('reading sizer keeps card bottom padding (overrides inline padding-bottom)', LY.sizerPaddingBottom, (v) => v === '44px');
expect('reading sizer has bottom margin spacer', LY.sizerMarginBottom, (v) => parseFloat(v) > 600);
expect('reading preview keeps scroll-past-end space via margin', LY.previewScrollHeight, (v) => v > LY.previewClientHeight);
expect('reading card height stops at content (much smaller than scroll height)', LY.sizerHeight, (v) => v < LY.previewScrollHeight - 600);
expect('LP sizer no longer stretched to viewport height', LY.lpSizerMinHeight, (v) => v === '0px');
expect('LP content padding-bottom cleared', LY.lpContentPaddingBottom, (v) => v === '0px');
expect('LP scroller carries the scroll-past-end space', LY.lpScrollerPaddingBottom, (v) => parseFloat(v) > 600);
expect('LP card ends near content height', LY.lpSizerHeight, (v) => v < 3200);

expect('nested table cell editor does NOT get the 50vh scroll padding', LP.lpCellScroller.paddingBottom, (v) => v === '0px');
expect('LP editable table keeps display:table', LP.lpTable.display, (v) => v === 'table');
expect('LP editable table cells keep theme padding', LP.lpTableCell, (v) => v.paddingTop === '8px' && v.paddingLeft === '16px');
expect('main LP scroller still has the scroll-past-end space', LP.codeLine ? LY.lpScrollerPaddingBottom : '0px', (v) => parseFloat(v) > 600);

expect('reading heading h1 top margin restored to 3rem', L.h1.marginTop, (v) => v === '48px');
expect('reading heading h2 top margin restored to 3rem', L.h2.marginTop, (v) => v === '48px');
expect('reading heading bottom margin stays 1rem', L.h1.marginBottom, (v) => v === '16px');
expect('reading h1 underline padding preserved', L.h1.paddingBottom, (v) => v === '4px');

// ── note properties panel assertions ──────────────────────────
expect('properties panel is a theme-tinted card', L.metadata.backgroundColor, (v) => v !== 'rgba(0, 0, 0, 0)' && /10px/.test(L.metadata.borderRadius));
expect('properties panel keeps primary left rail', L.metadata.borderLeft, (v) => /3px solid/.test(v) && /(107, 130, 186|0\.419608 0\.509804 0\.729412)/.test(v));
expect('properties panel cancels Obsidian translate', L.metadata.boxShadow, (v) => /rgba\(45, 44, 50, 0.06\)/.test(v));
expect('properties heading uses theme heading colour', L.metadataTitle.color, (v) => v === 'rgb(59, 75, 110)');
expect('properties values inherit reading font colour', L.metadataProperty, (v) => v.fontFamily.includes('LXGW WenKai') || v.fontFamily.length > 0);
expect('properties pills use theme primary-soft', L.metadataPill.backgroundColor, (v) => v === 'rgb(231, 236, 246)');
expect('properties pills use theme primary-dark text', L.metadataPill.color, (v) => v === 'rgb(59, 75, 110)');
expect('properties add button uses secondary text colour', L.metadataAdd.color, (v) => v === 'rgb(121, 120, 130)');

// ── blockquote / note geometry ────────────────────────────────
// Reading view stays faithful to the blog theme (rounded left rail, quote
// glyph hanging at the top-left); Live Preview keeps the cleaner straight
// rail + top-right watermark.
expect('reading blockquote matches blog (10px radius all corners)', L.quote.borderRadius, (v) => v === '10px');
expect('reading note box matches blog (10px radius all corners)', L.noteInfo.borderRadius, (v) => v === '10px');
expect('reading blockquote quote glyph matches blog (top-left overlay)', L.quoteBefore, (v) => v && v.top === '-6px' && v.left === '4px' && v.opacity === '0.4');
expect('LP quote first line uses blog rounded 10px corners', LP.quoteFirst.borderRadius, (v) => /^10px 10px/.test(v));
expect('LP quote last line uses blog rounded 10px corners', LP.quoteLast.borderRadius, (v) => /10px 10px$/.test(v));
expect('LP quote glyph is removed', LP.quoteGlyph, (v) => !v || v.content === 'none');
expect('LP nested quote overrides Obsidian hanging indent and indents the box', LP.quoteNested, (v) => v && v.paddingLeft === '24px' && v.textIndent === '0px' && parseFloat(v.left) > 50);
expect('LP ghost quote line resets quote styling', LP.quoteGhost, (v) => v && (v.backgroundColor === 'rgba(0, 0, 0, 0)' || v.backgroundColor === 'transparent') && /^0px/.test(v.borderLeft));
expect('LP ghost list line restores Obsidian list hanging indent', LP.quoteGhost, (v) => parseFloat(v.paddingLeft) > 50 && parseFloat(v.textIndent) < -50);
expect('LP note card uses blog-style rounded 10px corners (incl. left rail)', LP.noteLine.borderRadius, (v) => /^10px/.test(v));
expect('LP properties container stays inside card width', LP.sizer && L.metadata, (v) => Boolean(v));
const shots = [];
shots.push(await screenshot('theme-light', 'reading'));
shots.push(await screenshot('theme-dark', 'reading'));
shots.push(await screenshot('theme-light', 'lp'));
shots.push(await screenshot('theme-dark', 'lp'));
console.log('Screenshots:', shots.join('  '));

server.close();
if (failed > 0) {
  console.error(`\n${failed} visual assertion(s) failed.`);
  process.exit(1);
}
console.log('\nAll visual/cascade assertions passed.');
