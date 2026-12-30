import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computeLivePreviewItems } from '../src/lp-model.ts';

const POSTS_DIR = 'D:/Project/Shionyori.github.io/source/_posts';
const DEMO = fs.readFileSync(path.join(POSTS_DIR, 'hexo-theme-shion组件演示.md'), 'utf8');

test('Live Preview renders a preview widget for a table glued to a paragraph', () => {
  const text = [
    '符合 awaitable 的类就是一个没有任何成员变量的类，但它必须实现以下三个方法：',
    '| 方法 | 调用时机 | 返回值含义 |',
    '| --- | --- | --- |',
    '| `await_ready()` | `co_await` 执行时首先调用 | `true`不挂起；`false`需要挂起 |',
  ].join('\n');
  const items = computeLivePreviewItems(text, [{ from: 0, to: 0 }]);
  const tableWidgets = items.filter((i) => i.kind === 'widget' && i.widget === 'table');
  assert.equal(tableWidgets.length, 1);
  assert.ok(tableWidgets[0].markdown.startsWith('| 方法'));
  assert.equal(text.slice(tableWidgets[0].from, tableWidgets[0].to), tableWidgets[0].markdown);
  assert.match(text.slice(tableWidgets[0].from - 1, tableWidgets[0].from), /\n/);

  // Cursor inside the table shows the raw editable source.
  const inside = computeLivePreviewItems(text, [
    { from: tableWidgets[0].from + 5, to: tableWidgets[0].from + 5 },
  ]);
  assert.equal(
    inside.some((i) => i.kind === 'widget' && i.widget === 'table'),
    false,
  );
});

test('Live Preview options can keep source text for blocks/inline while notes stay rendered', () => {
  const items = computeLivePreviewItems(
    DEMO,
    [{ from: 0, to: 0 }],
    { renderNotes: true, renderBlocks: false, renderInline: false },
  );
  const widgets = items.filter((i) => i.kind === 'widget');
  assert.equal(widgets.length, 0, 'no widgets for details/tabs/blockquote/image/link cards');
  const marks = items.filter((i) => i.kind === 'mark');
  assert.ok(marks.length > 0);
  assert.ok(marks.every((m) => m.className === 'shion-lp-tag-source'));
  // note boxes are still drawn
  assert.ok(items.some((i) => i.kind === 'line' && i.className.includes('shion-lp-note-info')));
  // details open marker is no longer hidden, it is marked as source
  const detailsIdx = DEMO.indexOf('{% details');
  assert.equal(items.some((i) => i.kind === 'hide' && i.from === detailsIdx), false);
  assert.ok(marks.some((m) => m.from === detailsIdx && m.to > m.from));
  // inline image tag is marked as source instead of replaced by a widget
  const imgIdx = DEMO.indexOf('{% image');
  assert.ok(marks.some((m) => m.from === imgIdx));
  // tabs tab-comment separators are marked too
  const tabCommentIdx = DEMO.indexOf('<!-- tab TypeScript -->');
  assert.ok(marks.some((m) => m.from <= tabCommentIdx && m.to >= tabCommentIdx + 10));
  // hide items only come from the rendered notes (open/close markers)
  assert.equal(items.filter((i) => i.kind === 'hide').length, 8);

  const noteText = '{% note info %}\n内容\n{% endnote %}';
  const cursor = noteText.indexOf('内容') + 1;
  const noNotes = computeLivePreviewItems(
    noteText,
    [{ from: cursor, to: cursor }],
    { renderNotes: false, renderBlocks: false, renderInline: false },
  );
  assert.equal(noNotes.some((i) => i.kind === 'line'), false);
  assert.equal(noNotes.some((i) => i.kind === 'hide'), false);
  assert.equal(noNotes.filter((i) => i.kind === 'mark').length, 2);
});

test('Live Preview model covers all demo tags and ignores code fences', () => {
  const items = computeLivePreviewItems(DEMO, [{ from: 0, to: 0 }]);
  const counts = {};
  for (const i of items) {
    const k = i.kind === 'widget' ? `widget:${i.widget}` : i.kind;
    counts[k] = (counts[k] || 0) + 1;
  }
  assert.equal(counts['widget:image'], 4);
  assert.equal(counts['widget:linkCard'], 2);
  assert.equal(counts['widget:postLinkCard'], 1);
  assert.equal(counts['widget:block'], 5, 'details(1) + tabs(2) + blockquote(2)');
  assert.equal(counts['widget:table'] || 0, 0, 'normally spaced tables are left to Obsidian');
  assert.ok(counts.line > 10, 'note lines, blank-line gaps and quote boundaries decorated');
  assert.equal(counts.hide, 8, 'only the 4 notes hide marker lines');

  const widgets = items.filter((i) => i.kind === 'widget');
  for (const w of widgets) {
    assert.ok(w.to > w.from);
    assert.ok(w.from >= 0 && w.to <= DEMO.length);
  }
  for (const item of items.filter((i) => i.kind === 'line')) {
    // line decorations must sit at the start of a line
    assert.equal(item.from === 0 || DEMO[item.from - 1] === '\n', true);
  }
});

test('Live Preview marker lines reveal raw source when the cursor is inside them, but keep content box', () => {
  const openIdx = DEMO.indexOf('{% note info %}');
  const items = computeLivePreviewItems(DEMO, [{ from: openIdx + 4, to: openIdx + 4 }]);
  assert.equal(
    items.some((i) => i.kind === 'hide' && i.from === openIdx),
    false,
    'open marker must not be hidden while cursor is on it',
  );
  assert.ok(
    items.some(
      (i) => i.kind === 'line' && i.from > openIdx && i.className.includes('shion-lp-note-info'),
    ),
    'content lines stay styled',
  );

  // Cursor inside an inline tag reveals its raw source.
  const imgIdx = DEMO.indexOf('{% image');
  const rawImage = computeLivePreviewItems(DEMO, [{ from: imgIdx + 2, to: imgIdx + 2 }]);
  assert.equal(
    rawImage.some(
      (i) => i.kind === 'widget' && i.widget === 'image' && i.from === imgIdx,
    ),
    false,
  );
  // A selection overlapping the image also reveals raw source.
  const selImage = computeLivePreviewItems(DEMO, [
    { from: imgIdx + 1, to: imgIdx + 5 },
  ]);
  assert.equal(
    selImage.some((i) => i.kind === 'widget' && i.widget === 'image' && i.from === imgIdx),
    false,
  );

  // With the cursor far away everything renders.
  const away = computeLivePreviewItems(DEMO, [
    { from: DEMO.length - 1, to: DEMO.length - 1 },
  ]);
  assert.ok(away.some((i) => i.kind === 'widget' && i.widget === 'image' && i.from === imgIdx));
});

test('Live Preview note line classes include variant and first/last boundaries', () => {
  const text = ['前文', '', '{% note warning %}', '第一行', '第二行', '{% endnote %}', '', '后文'].join(
    '\n',
  );
  const items = computeLivePreviewItems(text, [{ from: 0, to: 0 }]);
  const lines = items.filter((i) => i.kind === 'line');
  const noteLines = lines.filter((l) => l.className.includes('shion-lp-note'));
  assert.equal(noteLines.length, 2);
  assert.match(noteLines[0].className, /shion-lp-note-warning/);
  assert.match(noteLines[0].className, /shion-lp-note-first/);
  assert.doesNotMatch(noteLines[0].className, /shion-lp-note-last/);
  assert.match(noteLines[1].className, /shion-lp-note-last/);
  assert.equal(
    items.filter((i) => i.kind === 'hide').length,
    2,
    'open and close markers hidden',
  );
  // marker lines themselves never get box line classes
  const markers = items.filter((i) => i.kind === 'hide').map((i) => i.from);
  assert.ok(noteLines.every((l) => !markers.includes(l.from)));
  // blank lines shrink to the paragraph gap; marker lines collapse
  const gaps = lines.filter((l) => l.className.includes('shion-lp-paragraph-gap'));
  assert.equal(gaps.length, 2);
  const collapsed = lines.filter((l) => l.className.includes('shion-lp-hidden-marker-line'));
  assert.equal(collapsed.length, 2);
});

test('Live Preview note code blocks are marked as a code band inside the note box', () => {
  const text = [
    '前文',
    '',
    '{% note info %}',
    '说明文字',
    '```cpp',
    'int main() {',
    '',
    '    return 0;',
    '}',
    '```',
    '结尾文字',
    '{% endnote %}',
  ].join('\n');
  const items = computeLivePreviewItems(text, [{ from: 0, to: 0 }]);
  const lines = items.filter((i) => i.kind === 'line');
  const lineAt = (ln) => {
    const start = text.split('\n').slice(0, ln - 1).join('\n').length + (ln > 1 ? 1 : 0);
    return lines.find((l) => l.from === start);
  };
  // text lines are ordinary note lines
  assert.match(lineAt(4).className, /shion-lp-note-info/);
  assert.doesNotMatch(lineAt(4).className, /shion-lp-note-code/);
  assert.match(lineAt(11).className, /shion-lp-note-last/);
  // fenced code lines (including blank line inside the fence) become the code band
  assert.match(lineAt(5).className, /shion-lp-note-code/);
  assert.match(lineAt(5).className, /shion-lp-note-code-first/);
  assert.doesNotMatch(lineAt(5).className, /shion-lp-note-code-last/);
  assert.match(lineAt(6).className, /shion-lp-note-code/);
  assert.doesNotMatch(lineAt(6).className, /shion-lp-note-code-first/);
  assert.match(lineAt(7).className, /shion-lp-note-code/);
  assert.match(lineAt(9).className, /shion-lp-note-code/);
  assert.match(lineAt(10).className, /shion-lp-note-code-last/);
  // code lines must not get paragraph-gap blank-line styling
  assert.doesNotMatch(lineAt(7).className, /shion-lp-paragraph-gap/);
});

test('Live Preview styles quotes nested in lists and marks ghost-safe list lines', () => {
  const text = [
    '- 外层层级',
    '    - 嵌套列表项',
    '    > 列表内的引用',
    '    - 嵌套列表项二',
    '',
    '> 顶层引用',
  ].join('\n');
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  const items = computeLivePreviewItems(text, [{ from: 0, to: 0 }]).filter(
    (i) => i.kind === 'line',
  );
  const lineAt = (ln) => items.find((l) => l.from === starts[ln - 1]);
  const nestedQuote = lineAt(3);
  assert.match(nestedQuote.className, /shion-lp-quote-line/);
  assert.match(nestedQuote.className, /shion-lp-quote-first/);
  assert.match(nestedQuote.className, /shion-lp-quote-last/);
  assert.match(nestedQuote.className, /shion-lp-quote-list-4/);
  const nextList = lineAt(4);
  assert.match(nextList.className, /shion-lp-list-indent-4/);
  assert.doesNotMatch(nextList.className, /shion-lp-quote-line/);
  const topQuote = lineAt(6);
  assert.match(topQuote.className, /shion-lp-quote-line/);
  assert.doesNotMatch(topQuote.className, /shion-lp-quote-list-/);
});

test('Live Preview keeps ==highlight== with bold/inline-code as one range', () => {
  const text =
    '特点是==**被观察者**直接持有**观察者**的实例/回调（如 `std::function`、函数指针等）===，另有 `a == b` 和 a == b';
  const items = computeLivePreviewItems(text, [{ from: 0, to: 0 }]);
  const highlights = items.filter((i) => i.kind === 'mark' && i.className === 'shion-lp-highlight');
  assert.equal(highlights.length, 1);
  const hl = highlights[0];
  assert.equal(
    text.slice(hl.from, hl.to),
    '**被观察者**直接持有**观察者**的实例/回调（如 `std::function`、函数指针等）',
  );
  const pads = items.filter((i) => i.kind === 'hl-pad');
  assert.deepEqual(
    pads.map((p) => [p.side, p.from]),
    [
      ['start', hl.from],
      ['end', hl.to],
    ],
  );
  // fenced code and inline code comparisons must not become highlights
  const fenced = '```cpp\nconst char* s = "a == b";\n```';
  assert.equal(
    computeLivePreviewItems(fenced, [{ from: 0, to: 0 }]).some(
      (i) => i.kind === 'mark' && i.className === 'shion-lp-highlight',
    ),
    false,
  );
});

test('Live Preview renders details/tabs/blockquote as block widgets and reveals source inside', () => {
  const text = [
    '{% details "标题" %}',
    '内容',
    '{% enddetails %}',
    '',
    '{% tabs %}',
    '<!-- tab A -->',
    'a',
    '{% endtabs %}',
    '',
    '{% blockquote "作者" "出处" %}',
    '引用',
    '{% endblockquote %}',
  ].join('\n');
  // Cursor on the blank line between blocks (outside every block range).
  const blankPos = text.indexOf('\n\n') + 1;
  const items = computeLivePreviewItems(text, [{ from: blankPos, to: blankPos }]);
  const blocks = items.filter((i) => i.kind === 'widget' && i.widget === 'block');
  assert.equal(blocks.length, 3);
  assert.equal(
    text.slice(blocks[0].from, blocks[0].to),
    '{% details "标题" %}\n内容\n{% enddetails %}',
  );
  assert.deepEqual(
    blocks.map((b) => b.token.type),
    ['details', 'tabs', 'blockquote'],
  );

  // Cursor inside the details block: no widget, raw markdown with tinted markers.
  const insidePos = text.indexOf('内容') + 1;
  const inside = computeLivePreviewItems(text, [{ from: insidePos, to: insidePos }]);
  assert.equal(
    inside.some((i) => i.kind === 'widget' && i.token?.type === 'details'),
    false,
  );
  assert.ok(inside.some((i) => i.kind === 'mark' && i.from === 0));
  assert.ok(inside.some((i) => i.kind === 'widget' && i.token?.type === 'tabs'));
});

test('Live Preview shrinks blank lines outside code fences and marks native quote boundaries', () => {
  const text = [
    '段落一',
    '',
    '```cpp',
    '',
    'int x;',
    '```',
    '',
    '> 引用一',
    '> 引用二',
    '',
    '段落二',
  ].join('\n');
  const items = computeLivePreviewItems(text, [{ from: 0, to: 0 }]);
  const lineItems = items.filter((i) => i.kind === 'line');
  const gapStarts = lineItems
    .filter((l) => l.className.includes('shion-lp-paragraph-gap'))
    .map((l) => l.from);
  const lineStart = (line) => text.split('\n').slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
  assert.ok(gapStarts.includes(lineStart(2)), 'blank line between paragraphs shrinks');
  assert.ok(!gapStarts.includes(lineStart(4)), 'blank line inside code fence untouched');
  assert.ok(gapStarts.includes(lineStart(10)), 'blank line before final paragraph shrinks');
  const quoteItems = lineItems.filter((l) => l.className.includes('shion-lp-quote-'));
  assert.equal(quoteItems.length, 2);
  assert.match(quoteItems[0].className, /shion-lp-quote-first/);
  assert.match(quoteItems[1].className, /shion-lp-quote-last/);
});
