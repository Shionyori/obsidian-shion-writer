/**
 * Pure parser for the hexo-theme-shion tag syntax.
 *
 * The same source text is consumed by Hexo on the blog side and by this
 * plugin on the Obsidian side. Nothing in here depends on Obsidian or the DOM
 * so it can be unit-tested in plain Node.
 */

export type BlockTagType = 'note' | 'details' | 'tabs' | 'blockquote';
export type InlineTagType = 'image' | 'linkCard' | 'postLinkCard';
export type TagType = BlockTagType | InlineTagType;

export interface TagToken {
  type: TagType;
  /** Raw source text of the whole tag (open..close for block tags). */
  raw: string;
  /** Offset of the tag start in the source text. */
  start: number;
  /** Offset just past the tag end in the source text. */
  end: number;
  /** 1-based line numbers, matching mdast/Obsidian section info. */
  startLine: number;
  endLine: number;
  /** Raw argument string (after the tag name). */
  argsRaw: string;
  /** Whitespace/quote aware argument tokens. */
  argsTokens: string[];
  /** Block tags only: inner markdown source. */
  content?: string;
  contentStart?: number;
  contentEnd?: number;
  /** Block tags only: offsets of the open/close markers. */
  openStart?: number;
  openEnd?: number;
  closeStart?: number;
  closeEnd?: number;
}

export interface ImageArgs {
  src: string;
  alt: string;
  caption: string;
  width: string;
  height: string;
  classes: string[];
  nozoom: boolean;
  inline: boolean;
  align: 'left' | 'center' | 'right' | '';
}

export interface TabBlock {
  label: string;
  body: string;
}

const OPEN_BLOCK = /\{%-?\s*(note|details|tabs|blockquote)\b([^\n]*?)-?%\}/g;
const CLOSE_BLOCK = /\{%-?\s*end(note|details|tabs|blockquote)\s*-?%\}/g;
const INLINE_TAG = /\{%-?\s*(image|linkCard|postLinkCard)\b([^\n]*?)-?%\}/g;

/**
 * Replace the contents of fenced code blocks and inline code spans with
 * spaces, keeping offsets and newlines intact. Tag-looking text inside code
 * samples (including the theme demo post) must never be parsed as a tag.
 */
export function maskCode(text: string): string {
  const lines = text.split('\n');
  let fence: { char: string; len: number } | null = null;
  const maskedLines = lines.map((line) => {
    if (fence) {
      const close = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) {
        fence = null;
      }
      return ' '.repeat(line.length);
    }
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (open) {
      fence = { char: open[1][0], len: open[1].length };
      return ' '.repeat(line.length);
    }
    return line;
  });
  return maskInlineCode(maskedLines.join('\n'));
}

function maskInlineCode(text: string): string {
  const arr = text.split('');
  let i = 0;
  while (i < arr.length) {
    if (arr[i] !== '`' || (i > 0 && arr[i - 1] === '\\')) {
      i++;
      continue;
    }
    let run = 0;
    while (arr[i + run] === '`') run++;
    let j = i + run;
    let close = -1;
    while (j < arr.length) {
      if (arr[j] === '`') {
        let m = 0;
        while (arr[j + m] === '`') m++;
        if (m === run) {
          close = j;
          break;
        }
        j += m;
        continue;
      }
      // Inline code never spans a blank line.
      if (arr[j] === '\n' && arr[j + 1] === '\n') break;
      j++;
    }
    if (close >= 0) {
      for (let k = i; k < close + run; k++) {
        if (arr[k] !== '\n') arr[k] = ' ';
      }
      i = close + run;
    } else {
      i += run;
    }
  }
  return arr.join('');
}

/** Tokenize a tag argument string, respecting single/double quotes. */
export function tokenizeArgs(input: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < input.length) {
    while (i < input.length && /\s/.test(input[i])) i++;
    if (i >= input.length) break;
    let token = '';
    let quote: string | null = null;
    while (i < input.length) {
      const ch = input[i];
      if (quote) {
        if (ch === '\\' && i + 1 < input.length && (input[i + 1] === quote || input[i + 1] === '\\')) {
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

export function lineIndex(text: string): number[] | null {
  const starts: number[] = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

export function lineAtOffset(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1; // 1-based
}

interface RawOpen {
  index: number;
  end: number;
  name: BlockTagType;
  argsRaw: string;
}

interface RawClose {
  index: number;
  end: number;
  name: BlockTagType;
}

function isContained(inner: TagToken, outer: TagToken): boolean {
  return inner.start >= outer.start && inner.end <= outer.end && inner !== outer;
}

/**
 * Parse all top-level tags in a markdown document/fragment.
 *
 * Block tags (`note`, `details`, `tabs`, `blockquote`) are matched with a
 * stack so nesting works. Inline tags inside a block belong to the block's
 * `content` and are found again when that content is parsed recursively.
 */
export function parseTags(text: string): TagToken[] {
  const masked = maskCode(text);
  const starts = lineIndex(text)!;

  // Collect all block open/close events in source order.
  const opens: RawOpen[] = [];
  const closes: RawClose[] = [];
  let m: RegExpExecArray | null;
  OPEN_BLOCK.lastIndex = 0;
  while ((m = OPEN_BLOCK.exec(masked))) {
    opens.push({
      index: m.index,
      end: m.index + m[0].length,
      name: m[1] as BlockTagType,
      argsRaw: (m[2] || '').trim(),
    });
  }
  CLOSE_BLOCK.lastIndex = 0;
  while ((m = CLOSE_BLOCK.exec(masked))) {
    closes.push({ index: m.index, end: m.index + m[0].length, name: m[1] as BlockTagType });
  }
  type OpenEvent = RawOpen & { kind: 'open' };
  type CloseEvent = RawClose & { kind: 'close' };
  const events: (OpenEvent | CloseEvent)[] = [
    ...opens.map((o): OpenEvent => ({ ...o, kind: 'open' })),
    ...closes.map((c): CloseEvent => ({ ...c, kind: 'close' })),
  ].sort((a, b) => a.index - b.index);

  const stack: OpenEvent[] = [];
  const blocks: TagToken[] = [];
  for (const ev of events) {
    if (ev.kind === 'open') {
      stack.push(ev);
      continue;
    }
    // Close: match the nearest open of the same type.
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
    const token: TagToken = {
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
      closeEnd: ev.end,
    };
    blocks.push(token);
  }

  // Top-level block tokens only: nested blocks are handled while rendering the
  // parent's content.
  const topBlocks = blocks.filter((b) => !blocks.some((o) => isContained(b, o)));

  // Inline tags that are not inside any block (or inside a block's content).
  const inline: TagToken[] = [];
  INLINE_TAG.lastIndex = 0;
  while ((m = INLINE_TAG.exec(masked))) {
    const start = m.index;
    const end = start + m[0].length;
    if (blocks.some((b) => start >= b.start && end <= b.end)) continue;
    const argsRaw = (m[2] || '').trim();
    inline.push({
      type: m[1] as InlineTagType,
      raw: m[0],
      start,
      end,
      startLine: lineAtOffset(starts, start),
      endLine: lineAtOffset(starts, Math.max(start, end - 1)),
      argsRaw,
      argsTokens: tokenizeArgs(argsRaw),
    });
  }

  return [...topBlocks, ...inline].sort((a, b) => a.start - b.start);
}

/** Parse a block's inner markdown (finds tags at its own top level). */
export function parseFragment(markdown: string): TagToken[] {
  return parseTags(markdown);
}

export function parseNoteVariant(argsTokens: string[]): 'info' | 'warning' | 'success' | 'danger' {
  const v = (argsTokens[0] || 'info').toLowerCase();
  return v === 'warning' || v === 'success' || v === 'danger' ? v : 'info';
}

/** Details label: `{% details "标题" %}` (first token, or whole unquoted text). */
export function parseDetailsSummary(argsRaw: string, argsTokens: string[]): string {
  if (argsTokens.length === 0) return 'Details';
  if (argsTokens.length === 1) return argsTokens[0] || 'Details';
  // Multi-word unquoted label: keep the full text rather than dropping words.
  return argsRaw.trim() || 'Details';
}

export function parseTabsActive(argsTokens: string[]): number {
  const n = parseInt(argsTokens[0] || '', 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function parseBlockquoteArgs(argsTokens: string[]): { author: string; source: string } {
  return { author: argsTokens[0] || '', source: argsTokens[1] || '' };
}

const KNOWN_IMAGE_CLASSES = ['align-left', 'align-right', 'align-center', 'no-zoom', 'inline'];
const ALIGN_MAP: Record<string, string> = {
  left: 'align-left',
  center: 'align-center',
  right: 'align-right',
};

export function parseImageArgs(argsTokens: string[]): ImageArgs {
  let src = '';
  let alt = '';
  let caption = '';
  let width = '';
  let height = '';
  const classes: string[] = [];
  let align: ImageArgs['align'] = '';
  let nozoom = false;
  let inline = false;

  const hasNamed = argsTokens.some((t) => t.includes('=') && t.indexOf('=') > 0);
  if (hasNamed) {
    const named: Record<string, string> = {};
    const rest: string[] = [];
    for (const token of argsTokens) {
      const eq = token.indexOf('=');
      if (eq > 0) named[token.slice(0, eq)] = token.slice(eq + 1);
      else rest.push(token);
    }
    src = named.src || '';
    alt = named.alt || '';
    if (named.align && ALIGN_MAP[named.align]) {
      classes.push(ALIGN_MAP[named.align]);
      align = named.align as ImageArgs['align'];
    }
    if (named.nozoom === 'true') {
      classes.push('no-zoom');
      nozoom = true;
    }
    if (named.inline === 'true') {
      classes.push('inline');
      inline = true;
    }
    if (named.class) {
      for (const c of named.class.split(/\s+/).filter((c) => KNOWN_IMAGE_CLASSES.includes(c))) {
        classes.push(c);
      }
    }
    for (const r of rest) {
      if (KNOWN_IMAGE_CLASSES.includes(r)) classes.push(r);
    }
    const captionParts = named.caption ? [named.caption] : [];
    for (const r of rest) if (!KNOWN_IMAGE_CLASSES.includes(r)) captionParts.push(r);
    caption = captionParts.join(' ');
    if (named.size) {
      const parts = named.size.split(/\s+/);
      width = parts[0] || '';
      height = parts[1] || '';
    }
  } else {
    src = argsTokens[0] || '';
    alt = argsTokens[1] || '';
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
        height = '';
      }
    }
    if (cursor >= 0) caption = trailing.slice(0, cursor + 1).join(' ');
  }

  for (const c of classes) {
    if (c === 'align-left') align = 'left';
    else if (c === 'align-center') align = 'center';
    else if (c === 'align-right') align = 'right';
    else if (c === 'no-zoom') nozoom = true;
    else if (c === 'inline') inline = true;
  }

  return { src, alt, caption, width, height, classes, nozoom, inline, align };
}

export function parseLinkCardArgs(argsTokens: string[]): { title: string; url: string; desc: string } {
  return {
    title: argsTokens[0] || 'Link',
    url: argsTokens[1] || '#',
    desc: argsTokens[2] || '',
  };
}

export function parsePostLinkCardArgs(argsTokens: string[]): { slug: string } {
  return { slug: argsTokens[0] || '' };
}

const TAB_MARKER =
  /^[ \t]*<!--\s*tab(?:\s+("([^"]*)"|'([^']*)'|(.*?)))?\s*-->[ \t]*$/gm;
const TAB_LEADING_LABEL = /^\s*<!--\s*"([^"]*)"\s*-->\s*/;

/**
 * Split a `{% tabs %}` body into labeled panels.
 * Accepts the theme's `<!-- tab -->` + `<!-- "label" -->` form as well as the
 * shorter `<!-- tab Label -->` form used in the demo post.
 */
export function parseTabBlocks(content: string): TabBlock[] {
  const markers: { index: number; end: number; label: string }[] = [];
  TAB_MARKER.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TAB_MARKER.exec(content))) {
    const quoted = m[2] !== undefined ? m[2] : m[3];
    const bare = m[4] !== undefined ? m[4].trim() : '';
    markers.push({ index: m.index, end: m.index + m[0].length, label: quoted !== undefined ? quoted : bare });
  }

  if (markers.length === 0) {
    const trimmed = content.trim();
    return trimmed ? [{ label: 'Tab 1', body: trimmed }] : [];
  }

  const blocks: TabBlock[] = [];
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
      body: body.trim(),
    });
  }
  return blocks;
}

function isTableSeparatorLine(line: string): boolean {
  const s = line.trim();
  if (!s.includes('|') || !s.includes('-')) return false;
  return /^[\s|:\-]+$/.test(s);
}

function isAtxHeading(line: string): boolean {
  return /^\s{0,3}#{1,6}(\s|$)/.test(line);
}

function isThematicBreak(line: string): boolean {
  return /^\s{0,3}((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/.test(line);
}

/**
 * Obsidian's markdown parser (old remark-parse fork) does not let a table
 * interrupt a paragraph: when a table header directly follows a paragraph
 * line without a blank line, the table is swallowed into the paragraph and
 * rendered as literal pipe text. Hexo/marked renders it as a table, so the
 * documents are valid on the blog side.
 *
 * Insert a blank line before such tables in memory (never on disk) so the
 * reading view can render them correctly.
 */
/** 1-based line numbers that are inside fenced code blocks (including fences). */
export function fencedLineNumbers(text: string): Set<number> {
  const lines = text.split('\n');
  const out = new Set<number>();
  let fence: { char: string; len: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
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

export interface UnspacedTableRange {
  /** 1-based first line (table header). */
  startLine: number;
  /** 1-based last line (last row). */
  endLine: number;
  /** Offsets of the table block (start of header .. end of last row, no trailing \n). */
  from: number;
  to: number;
  /** The table source (header + separator + rows). */
  markdown: string;
}

/**
 * Find tables that directly follow a paragraph line without a blank line.
 * Used by Live Preview to render them as preview widgets and by the reading
 * view normalization helper.
 */
export function findUnspacedTables(text: string): UnspacedTableRange[] {
  const lines = text.split('\n');
  const starts = lineIndex(text)!;
  const out: UnspacedTableRange[] = [];
  let fence: { char: string; len: number } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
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
    if (!line.includes('|') || i === 0 || i + 1 >= lines.length) continue;
    if (!isTableSeparatorLine(lines[i + 1])) continue;
    const prevTrim = lines[i - 1].trim();
    const needsBlank =
      prevTrim !== '' &&
      !prevTrim.startsWith('|') &&
      !isAtxHeading(prevTrim) &&
      !isThematicBreak(prevTrim) &&
      !/^(?:`{3,}|~{3,})/.test(prevTrim);
    if (!needsBlank) continue;

    let last = i + 1;
    while (last + 1 < lines.length) {
      const next = lines[last + 1];
      if (next.trim() === '' || !next.includes('|')) break;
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
      markdown: lines.slice(i, last + 1).join('\n'),
    });
    i = last;
  }
  return out;
}

export function normalizeUnspacedTables(markdown: string): string {
  const lines = markdown.split('\n');
  const out: string[] = [];
  let fence: { char: string; len: number } | null = null;
  let changed = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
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

    if (line.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const prev = out.length > 0 ? out[out.length - 1] : '';
      const prevTrim = prev.trim();
      const needsBlank =
        prev.length > 0 &&
        prevTrim !== '' &&
        !prevTrim.startsWith('|') &&
        !isAtxHeading(prevTrim) &&
        !isThematicBreak(prevTrim) &&
        !/^(?:`{3,}|~{3,})/.test(prevTrim);
      if (needsBlank) {
        out.push('');
        changed = true;
      }
    }
    out.push(raw);
  }
  return changed ? out.join('\n') : markdown;
}

/** Intro text for `postLinkCard`: description → excerpt → first paragraph. */
export function makePostIntro(
  description: string | undefined,
  rawMarkdown: string,
  maxLen = 150,
): string {
  const clean = (s: string) =>
    s
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();

  if (description && description.trim()) {
    const text = clean(description);
    return text.length <= maxLen ? text : text.slice(0, maxLen) + '...';
  }
  // `<!-- more -->` excerpt if present.
  const moreIdx = rawMarkdown.search(/<!--\s*more\s*-->/);
  const source = moreIdx >= 0 ? rawMarkdown.slice(0, moreIdx) : rawMarkdown;
  // Strip frontmatter and headings/code fences before picking first paragraph.
  const body = source.replace(/^---\n[\s\S]*?\n---\n/, '');
  const lines = body.split('\n');
  const para: string[] = [];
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
  const text = clean(para.join(' ') || body);
  return text.length <= maxLen ? text : text.slice(0, maxLen) + '...';
}
