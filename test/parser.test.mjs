import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  maskCode,
  tokenizeArgs,
  parseTags,
  parseTabBlocks,
  parseImageArgs,
  parseNoteVariant,
  parseDetailsSummary,
  parseTabsActive,
  parseBlockquoteArgs,
  parseLinkCardArgs,
  parsePostLinkCardArgs,
  makePostIntro,
  normalizeUnspacedTables,
} from '../src/parser.ts';

const POSTS_DIR = 'D:/Project/Shionyori.github.io/source/_posts';
const DEMO = fs.readFileSync(path.join(POSTS_DIR, 'hexo-theme-shion组件演示.md'), 'utf8');

test('maskCode masks fenced and inline code while preserving offsets', () => {
  const text = 'before\n```njk\n{% note info %}\n{% endnote %}\n```\nafter `{% image src=x %}` done';
  const masked = maskCode(text);
  assert.equal(masked.length, text.length);
  assert.equal((masked.match(/\n/g) || []).length, (text.match(/\n/g) || []).length);
  assert.ok(!masked.includes('{% note'));
  assert.ok(!masked.includes('{% image'));
  assert.ok(masked.includes('before'));
  assert.ok(masked.includes('after'));
  // tags in prose are untouched
  const live = maskCode('a {% note info %} b');
  assert.ok(live.includes('{% note info %}'));
});

test('tags inside fenced code are never parsed', () => {
  const text = [
    '```njk',
    '{% note info %}',
    '示例',
    '{% endnote %}',
    '```',
    '',
    '{% note danger %}',
    '真实提示',
    '{% endnote %}',
  ].join('\n');
  const tokens = parseTags(text);
  assert.equal(tokens.length, 1);
  assert.equal(tokens[0].type, 'note');
  assert.equal(tokens[0].argsRaw, 'danger');
  assert.equal(tokens[0].startLine, 7);
  assert.equal(tokens[0].endLine, 9);
  assert.match(tokens[0].content, /真实提示/);
});

test('demo post parses live tokens with exact counts and ignores examples in code fences', () => {
  const tokens = parseTags(DEMO);
  const counts = {};
  for (const t of tokens) counts[t.type] = (counts[t.type] || 0) + 1;
  assert.deepEqual(counts, {
    note: 4,
    image: 4,
    blockquote: 2,
    details: 1,
    tabs: 2,
    linkCard: 2,
    postLinkCard: 1,
  });

  const notes = tokens.filter((t) => t.type === 'note');
  assert.deepEqual(
    notes.map((t) => parseNoteVariant(t.argsTokens)),
    ['info', 'warning', 'success', 'danger'],
  );
  assert.ok(notes.every((t) => t.startLine < t.endLine));

  const tabs = tokens.filter((t) => t.type === 'tabs');
  const firstTabs = parseTabBlocks(tabs[0].content);
  assert.deepEqual(
    firstTabs.map((b) => b.label),
    ['TypeScript', 'JavaScript', 'Python'],
  );
  assert.ok(firstTabs.every((b) => b.body.includes('```')));
  assert.equal(firstTabs[0].body.includes('interface SiteConfig'), true);

  const secondTabs = parseTabBlocks(tabs[1].content);
  assert.deepEqual(
    secondTabs.map((b) => b.label),
    ['第一项', '第二项'],
  );
  assert.equal(parseTabsActive(tabs[1].argsTokens), 1);

  const details = tokens.find((t) => t.type === 'details');
  assert.equal(parseDetailsSummary(details.argsRaw, details.argsTokens), '点击展开：环境配置步骤');

  const quotes = tokens.filter((t) => t.type === 'blockquote');
  assert.deepEqual(parseBlockquoteArgs(quotes[0].argsTokens), {
    author: 'Steve Jobs',
    source: 'Apple Special Event (2005)',
  });
  assert.deepEqual(parseBlockquoteArgs(quotes[1].argsTokens), {
    author: '杜甫',
    source: '茅屋为秋风所破歌',
  });

  const cards = tokens.filter((t) => t.type === 'linkCard');
  assert.deepEqual(parseLinkCardArgs(cards[0].argsTokens), {
    title: 'Hexo',
    url: 'https://hexo.io',
    desc: 'A fast, simple & powerful blog framework',
  });
  const postCard = tokens.find((t) => t.type === 'postLinkCard');
  assert.deepEqual(parsePostLinkCardArgs(postCard.argsTokens), {
    slug: 'hexo-theme-shion配置指南',
  });
});

test('all real blog posts parse without throwing and balanced tag counts', () => {
  const files = fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith('.md'));
  assert.ok(files.length >= 25, `expected the blog posts, got ${files.length}`);
  const totals = {};
  for (const file of files) {
    const text = fs.readFileSync(path.join(POSTS_DIR, file), 'utf8');
    const tokens = parseTags(text);
    for (const t of tokens) {
      totals[t.type] = (totals[t.type] || 0) + 1;
      assert.ok(t.end > t.start);
      assert.ok(t.startLine >= 1 && t.endLine >= t.startLine);
    }
  }
  // 30 live note blocks across the current posts (1 syntax sample lives in a
  // code fence and must not be counted).
  assert.equal(totals.note, 30);
  assert.equal(totals.tabs, 2);
  assert.equal(totals.details, 1);
  assert.equal(totals.blockquote, 2);
});

test('tokenizeArgs handles quotes, spaces in quotes and key=value forms', () => {
  assert.deepEqual(tokenizeArgs('info'), ['info']);
  assert.deepEqual(tokenizeArgs('"Steve Jobs" "Apple Special Event (2005)"'), [
    'Steve Jobs',
    'Apple Special Event (2005)',
  ]);
  assert.deepEqual(
    tokenizeArgs('src=https://a.com/x.png alt=Hero caption="带 空格 的标题" size="300 200"'),
    ['src=https://a.com/x.png', 'alt=Hero', 'caption=带 空格 的标题', 'size=300 200'],
  );
  assert.deepEqual(tokenizeArgs("'single quoted' plain"), ['single quoted', 'plain']);
});

test('parseImageArgs reproduces theme named / positional parsing', () => {
  const named = parseImageArgs(
    tokenizeArgs('src=/images/a.png alt=Hero caption="标题" size="300 200" align=center nozoom=true'),
  );
  assert.equal(named.src, '/images/a.png');
  assert.equal(named.alt, 'Hero');
  assert.equal(named.caption, '标题');
  assert.equal(named.width, '300');
  assert.equal(named.height, '200');
  assert.equal(named.align, 'center');
  assert.equal(named.nozoom, true);
  assert.deepEqual(named.classes, ['align-center', 'no-zoom']);

  const inline = parseImageArgs(tokenizeArgs('src=/a.png alt=A inline=true'));
  assert.equal(inline.inline, true);
  assert.deepEqual(inline.classes, ['inline']);

  const positional = parseImageArgs(tokenizeArgs('/images/a.png Alt Some caption 400 300 align-left'));
  assert.equal(positional.src, '/images/a.png');
  assert.equal(positional.alt, 'Alt');
  assert.equal(positional.caption, 'Some caption');
  assert.equal(positional.width, '400');
  assert.equal(positional.height, '300');
  assert.deepEqual(positional.classes, ['align-left']);

  const singleSize = parseImageArgs(tokenizeArgs('/images/a.png Alt caption 320'));
  assert.equal(singleSize.width, '320');
  assert.equal(singleSize.height, '');
  assert.equal(singleSize.caption, 'caption');
});

test('parseTabBlocks supports both marker styles and defaults', () => {
  const themeStyle = ['', '<!-- tab -->', '<!-- "Alpha" -->', 'body A', '<!-- tab -->', '<!-- "Beta" -->', 'body B'].join(
    '\n',
  );
  const blocks = parseTabBlocks(themeStyle);
  assert.deepEqual(
    blocks.map((b) => b.label),
    ['Alpha', 'Beta'],
  );
  assert.equal(blocks[0].body, 'body A');

  const shortStyle = ['', '<!-- tab One -->', 'a', '<!-- tab "Two Words" -->', 'b'].join('\n');
  const shortBlocks = parseTabBlocks(shortStyle);
  assert.deepEqual(
    shortBlocks.map((b) => b.label),
    ['One', 'Two Words'],
  );
  assert.deepEqual(parseTabBlocks('only body').map((b) => b.body), ['only body']);
});

test('makePostIntro prefers description, then <!-- more -->, then first paragraph', () => {
  assert.equal(makePostIntro('手写简介', '正文段落', 150), '手写简介');
  const raw = '---\ntitle: T\n---\n\n第一段内容。\n\n<!-- more -->\n\n第二段。';
  assert.equal(makePostIntro(undefined, raw, 150), '第一段内容。');
  const noMore = '---\ntitle: T\n---\n\n# 标题\n\n正文第一段，带 **强调**。\n\n第二段。';
  assert.equal(makePostIntro(undefined, noMore, 150), '正文第一段，带 **强调**。');
  assert.equal(makePostIntro('很长'.repeat(100), '', 10), '很长'.repeat(5) + '...');
});

test('normalizeUnspacedTables inserts a blank line only before glued tables', () => {
  const glued = ['说明文字：', '| 方法 | 时机 |', '| --- | --- |', '| a | b |'].join('\n');
  const normalized = normalizeUnspacedTables(glued);
  assert.equal(
    normalized,
    '说明文字：\n\n| 方法 | 时机 |\n| --- | --- |\n| a | b |',
  );
  assert.equal(normalizeUnspacedTables(normalized), normalized, 'idempotent');

  const spaced = '说明文字：\n\n| a | b |\n| --- | --- |\n| 1 | 2 |';
  assert.equal(normalizeUnspacedTables(spaced), spaced);
  const afterHeading = '# 标题\n| a | b |\n| --- | --- |';
  assert.equal(normalizeUnspacedTables(afterHeading), afterHeading);
  const afterHr = '---\n| a | b |\n| --- | --- |';
  assert.equal(normalizeUnspacedTables(afterHr), afterHr);
  const inFence = '\n```md\n文字\n| a | b |\n| --- | --- |\n```\n';
  assert.equal(normalizeUnspacedTables(inFence), inFence);

  // A full post body with one glued table in the middle.
  const post = ['# 标题', '', '说明文字：', '| 方法 | 时机 |', '| --- | --- |', '| a | b |', '', '后文'].join('\n');
  const fixed = normalizeUnspacedTables(post);
  assert.notEqual(fixed, post);
  assert.ok(fixed.includes('说明文字：\n\n| 方法'));
  assert.equal(fixed.split('\n').length, post.split('\n').length + 1, 'exactly one blank line added');
});
