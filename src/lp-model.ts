/**
 * Pure computation of Live Preview decorations from raw markdown.
 * Kept free of CodeMirror imports so it can be unit-tested in Node.
 */
import type { TagToken } from './parser.ts';
import {
  fencedLineNumbers,
  findUnspacedTables,
  lineIndex,
  parseNoteVariant,
  parseTags,
} from './parser.ts';

export type LPWidgetKind =
  | 'image'
  | 'linkCard'
  | 'postLinkCard'
  | 'block'
  | 'table';

export type LPItem =
  | { kind: 'line'; from: number; className: string }
  | { kind: 'mark'; from: number; to: number; className: string }
  | { kind: 'hide'; from: number; to: number }
  | {
      kind: 'widget';
      from: number;
      to: number;
      widget: LPWidgetKind;
      token?: TagToken;
      markdown?: string;
    }
  | { kind: 'hl-pad'; from: number; side: 'start' | 'end' };

export interface SelectionRange {
  from: number;
  to: number;
}

export interface LivePreviewModelOptions {
  /** Render `{% note %}` blocks as styled boxes in Live Preview. */
  renderNotes?: boolean;
  /** Render tabs / details / blockquote components in Live Preview. */
  renderBlocks?: boolean;
  /** Render image / link card components in Live Preview. */
  renderInline?: boolean;
}

const BLOCK_TYPES = new Set(['note', 'details', 'tabs', 'blockquote']);
const TAB_COMMENT =
  /^\s*<!--\s*tab(?:\s+("([^"]*)"|'([^']*)'|(.*?)))?\s*-->\s*$/;

function overlaps(sel: SelectionRange, from: number, to: number): boolean {
  if (sel.from === sel.to) return sel.from >= from && sel.from <= to;
  return sel.from < to && sel.to > from;
}

function selectionTouches(selections: SelectionRange[], from: number, to: number): boolean {
  return selections.some((s) => overlaps(s, from, to));
}

function lineOfOffset(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

interface AnalysisCache {
  text: string;
  tokens: TagToken[];
  tables: ReturnType<typeof findUnspacedTables>;
  fenced: Set<number>;
  starts: number[];
  lines: string[];
}

let cachedAnalysis: AnalysisCache | null = null;

function analyze(text: string): AnalysisCache {
  if (cachedAnalysis && cachedAnalysis.text === text) return cachedAnalysis;
  const lines = text.split('\n');
  const starts = lineIndex(text)!;
  const cache: AnalysisCache = {
    text,
    tokens: parseTags(text),
    tables: findUnspacedTables(text),
    fenced: fencedLineNumbers(text),
    starts,
    lines,
  };
  if (text.length <= 512 * 1024) cachedAnalysis = cache;
  return cache;
}

const tabCommentRegex = TAB_COMMENT;
function isTabCommentLine(raw: string): boolean {
  return tabCommentRegex.test(raw.trim());
}

/**
 * Compute decorations for Live Preview.
 *
 * Visual parity with the reading view:
 *  - `{% note %}` uses editable line-level boxes (markers hidden while the
 *    cursor is away, revealed when the cursor is on the marker line).
 *  - tabs / details / blockquote render as one block widget with the exact
 *    reading-view DOM; moving the cursor inside the block reveals the raw
 *    markdown source for editing.
 *  - image / link cards render as inline widgets (enabled by default).
 *  - blank lines are shrunk to the theme's paragraph gap, and hidden tag
 *    marker lines are collapsed so switching modes does not jump the layout.
 */
export function computeLivePreviewItems(
  text: string,
  selections: SelectionRange[],
  options: LivePreviewModelOptions = {},
): LPItem[] {
  const renderNotes = options.renderNotes !== false;
  const renderBlocks = options.renderBlocks !== false;
  const renderInline = options.renderInline !== false;

  const { tokens, tables, fenced, starts, lines } = analyze(text);
  const lineStart = (line: number): number => starts[line - 1] ?? 0;
  const lineEndNoNewline = (line: number): number =>
    line < starts.length ? starts[line] - 1 : text.length;
  const lineOf = (offset: number): number => lineOfOffset(starts, offset);

  const items: LPItem[] = [];
  const lineClasses = new Map<number, string[]>();
  const addLineClass = (line0: number, cls: string): void => {
    const list = lineClasses.get(line0);
    if (list) {
      if (!list.includes(cls)) list.push(cls);
    } else {
      lineClasses.set(line0, [cls]);
    }
  };
  const markSource = (from: number, to: number): void => {
    if (to > from && !selectionTouches(selections, from, to)) {
      items.push({ kind: 'mark', from, to, className: 'shion-lp-tag-source' });
    }
  };
  const markTabComments = (openLine: number, closeLine: number): void => {
    for (let line = openLine + 1; line < closeLine; line++) {
      const raw = text.slice(lineStart(line), lineEndNoNewline(line));
      if (!isTabCommentLine(raw)) continue;
      const lead = raw.length - raw.trimStart().length;
      markSource(lineStart(line) + lead, lineEndNoNewline(line));
    }
  };

  // Ranges replaced by block-level widgets (widgets, glued tables). Used to
  // avoid decorating lines hidden inside a widget.
  const replacedRanges: [number, number][] = [];
  const inReplacedRange = (offset: number): boolean =>
    replacedRanges.some(([from, to]) => offset >= from && offset <= to);

  // ── glued tables (Obsidian parser does not recognise them) ───────────
  for (const table of tables) {
    if (selectionTouches(selections, table.from, table.to)) continue;
    items.push({
      kind: 'widget',
      from: table.from,
      to: table.to,
      widget: 'table',
      markdown: table.markdown,
    });
    replacedRanges.push([table.from, table.to]);
  }

  // ── tags ────────────────────────────────────────────────────────────
  for (const token of tokens) {
    if (!BLOCK_TYPES.has(token.type)) {
      if (!renderInline) {
        markSource(token.start, token.end);
        continue;
      }
      if (selectionTouches(selections, token.start, token.end)) continue;
      items.push({
        kind: 'widget',
        from: token.start,
        to: token.end,
        widget: token.type as LPWidgetKind,
        token,
      });
      continue;
    }

    const openStart = token.openStart!;
    const openEnd = token.openEnd!;
    const closeStart = token.closeStart!;
    const closeEnd = token.closeEnd!;
    const openLine = lineOf(openStart);
    const closeLine = lineOf(closeStart);
    const openMarkerRaw = text.slice(openStart, openEnd).trim();
    const closeMarkerRaw = text.slice(closeStart, closeEnd).trim();
    const openLineSlice = () => text.slice(lineStart(openLine), lineEndNoNewline(openLine));
    const closeLineSlice = () => text.slice(lineStart(closeLine), lineEndNoNewline(closeLine));
    const openWholeLine = openLineSlice().trim() === openMarkerRaw;
    const closeWholeLine = closeLineSlice().trim() === closeMarkerRaw;

    const showRendered = token.type === 'note' ? renderNotes : renderBlocks;

    if (!showRendered) {
      // Source display: keep markers as editable text and only style them.
      markSource(openStart, openEnd);
      markSource(closeStart, closeEnd);
      if (token.type === 'tabs') markTabComments(openLine, closeLine);
      continue;
    }

    if (token.type !== 'note') {
      // Whole-block widget matching the reading view DOM.
      if (!openWholeLine || !closeWholeLine) {
        markSource(openStart, openEnd);
        markSource(closeStart, closeEnd);
        continue;
      }
      const blockFrom = lineStart(openLine);
      const blockTo = lineEndNoNewline(closeLine);
      if (selectionTouches(selections, blockFrom, blockTo)) {
        // Editing this block: show its raw markdown, tint the marker lines.
        markSource(openStart, openEnd);
        markSource(closeStart, closeEnd);
        if (token.type === 'tabs') markTabComments(openLine, closeLine);
        continue;
      }
      items.push({
        kind: 'widget',
        from: blockFrom,
        to: blockTo,
        widget: 'block',
        token,
      });
      replacedRanges.push([blockFrom, blockTo]);
      continue;
    }

    // ── note: editable line-level box approximation ───────────────────
    if (openWholeLine) {
      const from = lineStart(openLine);
      const to = lineEndNoNewline(openLine);
      if (!selectionTouches(selections, from, to) && to > from) {
        items.push({ kind: 'hide', from, to });
        addLineClass(openLine - 1, 'shion-lp-hidden-marker-line');
      }
    } else {
      markSource(openStart, openEnd);
    }

    if (closeWholeLine) {
      const from = lineStart(closeLine);
      const to = lineEndNoNewline(closeLine);
      if (!selectionTouches(selections, from, to) && to > from) {
        items.push({ kind: 'hide', from, to });
        addLineClass(closeLine - 1, 'shion-lp-hidden-marker-line');
      }
    } else {
      markSource(closeStart, closeEnd);
    }

    if (!openWholeLine || !closeWholeLine) continue;
    const firstContentLine = openLine + 1;
    const lastContentLine = closeLine - 1;
    if (lastContentLine < firstContentLine) continue;

    const variant = parseNoteVariant(token.argsTokens);
    const allContentLines: number[] = [];
    for (let line = firstContentLine; line <= lastContentLine; line++) {
      allContentLines.push(line);
    }
    const firstStyled = allContentLines[0];
    const lastStyled = allContentLines[allContentLines.length - 1];
    allContentLines.forEach((line, index) => {
      const classes = ['shion-lp', 'shion-lp-note', `shion-lp-note-${variant}`];
      if (line === firstStyled) classes.push('shion-lp-note-first');
      if (line === lastStyled) classes.push('shion-lp-note-last');
      if (fenced.has(line)) {
        // Fenced code inside the note: style it as a code band inside the
        // note box instead of letting Obsidian's code-block line rules
        // (borders, radius, line-number gutter) break the note's left rail.
        classes.push('shion-lp-note-code');
        const prevFenced = index > 0 && fenced.has(allContentLines[index - 1]);
        const nextFenced =
          index < allContentLines.length - 1 && fenced.has(allContentLines[index + 1]);
        if (!prevFenced) classes.push('shion-lp-note-code-first');
        if (!nextFenced) classes.push('shion-lp-note-code-last');
      }
      addLineClass(line - 1, classes.join(' '));
    });
  }

  // ── inline ==highlight== ranges ─────────────────────────────────────
  // Obsidian's LP highlighting splits .cm-highlight into one span per inline
  // token, so ==**bold** `code`== ends up as several separately padded chips.
  // Wrap the whole highlighted range in our own mark decoration so the
  // rendered highlight stays one continuous mark (like the blog <mark>).
  const collectHighlights = (lineIndex: number): void => {
    if (fenced.has(lineIndex + 1)) return;
    const raw = lines[lineIndex] ?? '';
    if (!raw.includes('==')) return;
    const lineFrom = starts[lineIndex];
    if (inReplacedRange(lineFrom)) return;
    let i = 0;
    let open = -1;
    while (i < raw.length) {
      const ch = raw[i];
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '`') {
        let n = 0;
        while (raw[i + n] === '`') n++;
        const closure = raw.indexOf('`'.repeat(n), i + n);
        i = closure !== -1 ? closure + n : i + n;
        continue;
      }
      if (ch === '=' && raw[i + 1] === '=') {
        if (open === -1) {
          const next = raw[i + 2];
          if (next !== undefined && !/\s/.test(next) && next !== '=') open = i + 2;
        } else {
          const prev = raw[i - 1];
          if (prev !== undefined && !/\s/.test(prev) && prev !== '=') {
            if (i > open) {
              items.push({
                kind: 'mark',
                from: lineFrom + open,
                to: lineFrom + i,
                className: 'shion-lp-highlight',
              });
              // Edge caps give the split highlight segments the blog's
              // 0.28em horizontal padding + 4px rounded outer corners.
              items.push({ kind: 'hl-pad', from: lineFrom + open, side: 'start' });
              items.push({ kind: 'hl-pad', from: lineFrom + i, side: 'end' });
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

  // ── blank lines & native blockquotes ────────────────────────────────
  const leadingCols = (raw: string): number => {
    let cols = 0;
    for (const ch of raw) {
      if (ch === ' ') cols++;
      else if (ch === '\t') cols += 4;
      else break;
    }
    return cols;
  };
  const LIST_MARKER_RE = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+/;
  const listMarkerIndent = (index: number): number | null => {
    const m = LIST_MARKER_RE.exec(lines[index] ?? '');
    return m ? leadingCols(m[1]) : null;
  };
  const quoteIndentCols = (index: number): number | null => {
    const raw = lines[index] ?? '';
    const m = /^([ \t]*)>/.exec(raw);
    return m ? leadingCols(m[1]) : null;
  };
  // A quote indented 4+ spaces is only a blockquote when it continues a list
  // item (otherwise it is an indented code block).
  const quoteInListContext = (index: number, cols: number): boolean => {
    for (let j = index - 1; j >= 0; j--) {
      const raw = lines[j] ?? '';
      if (raw.trim() === '') return false;
      if (/^[ \t]*>/.test(raw)) continue;
      const marker = listMarkerIndent(j);
      if (marker !== null) return marker <= cols;
      if (leadingCols(raw) < cols) return false;
    }
    return false;
  };
  const lineIsQuote = (index: number): boolean => {
    if (fenced.has(index + 1)) return false;
    const cols = quoteIndentCols(index);
    if (cols === null) return false;
    if (cols <= 3) return true;
    return quoteInListContext(index, cols);
  };
  // Indentation (in source columns) of the list item a quote is nested in.
  const enclosingListIndent = (index: number, cols: number): number | null => {
    for (let j = index - 1; j >= 0; j--) {
      const raw = lines[j] ?? '';
      if (raw.trim() === '') return null;
      if (quoteIndentCols(j) !== null) continue;
      const marker = listMarkerIndent(j);
      if (marker !== null) return marker <= cols ? marker : null;
      if (leadingCols(raw) < cols) return null;
    }
    return null;
  };
  const indentClass = (cols: number): number => Math.min(16, Math.max(0, cols));
  const replacedLineSpan = (fromOffset: number, toOffset: number): [number, number] => [
    lineOf(fromOffset),
    lineOf(Math.max(fromOffset, toOffset - 1)),
  ];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const from = starts[i];
    const to = i < starts.length - 1 ? starts[i + 1] - 1 : text.length;

    if (line.trim() === '') {
      if (i === lines.length - 1) continue; // trailing empty line at EOF
      if (fenced.has(i + 1)) continue;
      if (inReplacedRange(from)) continue;
      if (selectionTouches(selections, from, to)) continue;
      const adjacentWidget = replacedRanges.some(([wf, wt]) => {
        const [startLine, endLine] = replacedLineSpan(wf, wt);
        return endLine === i || startLine === i + 2;
      });
      addLineClass(i, adjacentWidget ? 'shion-lp-widget-gap-line' : 'shion-lp-paragraph-gap');
      continue;
    }

    if (lineIsQuote(i) && !inReplacedRange(from)) {
      const prevQuote = i > 0 && lineIsQuote(i - 1);
      const nextQuote = i + 1 < lines.length && lineIsQuote(i + 1);
      const classes: string[] = ['shion-lp-quote-line'];
      if (!prevQuote) classes.push('shion-lp-quote-first');
      if (!nextQuote) classes.push('shion-lp-quote-last');
      const cols = quoteIndentCols(i) ?? 0;
      const listIndent = enclosingListIndent(i, cols);
      if (listIndent !== null) {
        classes.push(`shion-lp-quote-list-${indentClass(listIndent)}`);
      }
      addLineClass(i, classes.join(' '));
      continue;
    }
    const markerIndent = listMarkerIndent(i);
    if (markerIndent !== null) {
      addLineClass(i, `shion-lp-list-indent-${indentClass(markerIndent)}`);
    }
  }

  for (const [line0, classes] of lineClasses) {
    items.push({
      kind: 'line',
      from: starts[line0] ?? 0,
      className: classes.join(' '),
    });
  }

  return items.sort((a, b) => a.from - b.from);
}
