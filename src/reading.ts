import {
  MarkdownPostProcessorContext,
  MarkdownRenderChild,
  MarkdownRenderer,
} from 'obsidian';
import {
  TagToken,
  parseTags,
  lineIndex,
  normalizeUnspacedTables,
} from './parser.ts';
import {
  buildDetailsShell,
  buildLinkCard,
  buildNoteShell,
  buildPostLinkCard,
  buildStyledBlockquote,
  buildTabsShell,
  noteVariantOf,
  postSlugOf,
  renderImageToken,
} from './dom.ts';
import { makeSrcResolver, openPostFile, resolvePostCard } from './paths.ts';
import { ShionPluginLike } from './types.ts';

const BLOCK_TYPES = new Set(['note', 'details', 'tabs', 'blockquote']);

const parseCache = new Map<string, TagToken[]>();
const MAX_CACHE = 6;

export function getParsedTokens(text: string): TagToken[] {
  const cached = parseCache.get(text);
  if (cached) return cached;
  const parsed = parseTags(text);
  parseCache.set(text, parsed);
  if (parseCache.size > MAX_CACHE) {
    const first = parseCache.keys().next().value;
    if (first !== undefined) parseCache.delete(first);
  }
  return parsed;
}

function isBlockToken(token: TagToken): boolean {
  return BLOCK_TYPES.has(token.type);
}

async function renderMarkdownChunk(
  plugin: ShionPluginLike,
  container: HTMLElement,
  markdown: string,
  sourcePath: string,
  ctx: MarkdownPostProcessorContext | null,
): Promise<void> {
  if (!markdown.trim()) return;
  const child = new MarkdownRenderChild(container);
  if (ctx) ctx.addChild(child);
  await MarkdownRenderer.render(plugin.app, markdown, container, sourcePath, child);
}

export async function renderMixedMarkdown(
  plugin: ShionPluginLike,
  container: HTMLElement,
  markdown: string,
  sourcePath: string,
  ctx: MarkdownPostProcessorContext | null,
): Promise<void> {
  if (!markdown.trim()) return;
  // Work around Obsidian's parser swallowing tables placed directly after a
  // paragraph line (valid on the Hexo/marked side).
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

export async function renderBlockToken(
  plugin: ShionPluginLike,
  container: HTMLElement,
  token: TagToken,
  sourcePath: string,
  ctx: MarkdownPostProcessorContext | null,
): Promise<void> {
  const content = (token.content || '').trim();
  switch (token.type) {
    case 'note': {
      const variant = noteVariantOf(token);
      const box = buildNoteShell(variant);
      container.appendChild(box);
      await renderMixedMarkdown(plugin, box, content, sourcePath, ctx);
      break;
    }
    case 'details': {
      const { details, body: inner } = buildDetailsShell(token);
      container.appendChild(details);
      await renderMixedMarkdown(plugin, inner, content, sourcePath, ctx);
      break;
    }
    case 'tabs': {
      const { root, panels } = buildTabsShell(token);
      container.appendChild(root);
      for (const panel of panels) {
        await renderMixedMarkdown(plugin, panel.container, panel.body, sourcePath, ctx);
      }
      break;
    }
    case 'blockquote': {
      const { quote, footer } = buildStyledBlockquote(token);
      container.appendChild(quote);
      await renderMixedMarkdown(plugin, quote, content, sourcePath, ctx);
      if (footer) quote.appendChild(footer);
      break;
    }
  }
}

export async function renderInlineToken(
  plugin: ShionPluginLike,
  container: HTMLElement,
  token: TagToken,
  sourcePath: string,
): Promise<void> {
  switch (token.type) {
    case 'image': {
      container.appendChild(renderImageToken(token, makeSrcResolver(plugin.app, sourcePath)));
      break;
    }
    case 'linkCard': {
      container.appendChild(buildLinkCard(token));
      break;
    }
    case 'postLinkCard': {
      const slug = postSlugOf(token);
      const post = await resolvePostCard(plugin.app, slug, sourcePath);
      if (!post) {
        const p = document.createElement('p');
        p.textContent = `Post not found: ${slug}`;
        container.appendChild(p);
        return;
      }
      container.appendChild(
        buildPostLinkCard(post, () => openPostFile(plugin.app, post.filePath, sourcePath)),
      );
      break;
    }
  }
}

/**
 * Markdown post processor for the reading view.
 *
 * Obsidian splits the preview into one section per top-level markdown block
 * (each paragraph, heading, code block…). A theme tag such as `{% note %}`
 * spans multiple sections, so:
 *   - the section that starts the tag renders the whole tag component;
 *   - the sections that fall inside the tag body are hidden;
 *   - sections containing only inline tags (`image`/`linkCard`) are re-rendered.
 */
export function createReadingPostProcessor(plugin: ShionPluginLike) {
  return async (el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> => {
    const preview = el.closest('.markdown-preview-view');
    if (preview) preview.classList.add('shion-doc');
    const rendered = el.closest('.markdown-rendered');
    if (rendered) rendered.classList.add('shion-doc');

    // Reset state from a previous render of this (recycled) section element.
    // Note: consumed sections are collapsed via CSS (`height: 0`, in flow)
    // rather than `display: none`; see the hide branch below.
    if (el.classList.contains('shion-tag-consumed')) {
      el.classList.remove('shion-tag-consumed');
    }
    if (el.dataset.shionConsumed === '1') {
      delete el.dataset.shionConsumed;
    }
    el.style.removeProperty('display');
    el.style.removeProperty('height');

    if (!plugin.settings.readingEnabled) return;
    if (document.body.classList.contains('shion-plain')) return;

    const info = ctx.getSectionInfo(el);
    if (!info) return;
    // Obsidian's section info is 0-based (mdast position line - 1); the tag
    // parser uses 1-based line numbers.
    const lineStart = info.lineStart + 1;
    const lineEnd = info.lineEnd + 1;
    const text = info.text;
    if (!text || !text.includes('{%')) {
      // Still handle tables placed directly after a paragraph line. Its own
      // section raw markdown is the only thing needed.
      await normalizeTableSection(plugin, el, ctx, lineStart, lineEnd, text);
      return;
    }

    const tokens = getParsedTokens(text);
    if (tokens.length === 0) return;

    const blocks = tokens.filter(isBlockToken);

    // A section inside a block tag body: hide it (the anchor section renders
    // the whole tag). The anchor is the section containing the open marker.
    let anchorBlock: TagToken | null = null;
    for (const block of blocks) {
      if (block.startLine >= lineStart && block.startLine <= lineEnd) {
        anchorBlock = block;
        break;
      }
      if (lineStart > block.startLine && lineStart <= block.endLine) {
        // Hide this section without `display: none`. Obsidian's reading view
        // measures each section's height from `el.offsetTop` and the next
        // sibling's `offsetTop`; a `display: none` element reports offsetTop 0,
        // which yields bogus negative / huge section heights and makes the
        // virtual scroller jump (e.g. from the shared_ptr code block straight
        // to the weak_ptr code block). Collapsing the box to zero height in
        // flow keeps offsetTop meaningful and measures as 0.
        el.classList.add('shion-tag-consumed');
        el.dataset.shionConsumed = '1';
        return;
      }
    }

    if (anchorBlock) {
      el.empty();
      const wrapper = document.createElement('div');
      wrapper.className = 'shion-tag-render';
      el.appendChild(wrapper);
      const sourcePath = ctx.sourcePath || '';
      await renderBlockToken(plugin, wrapper, anchorBlock, sourcePath, ctx);
      return;
    }

    // Inline tags: rebuild this section from its raw markdown.
    const starts = lineIndex(text)!;
    const sectionStart = starts[lineStart - 1] ?? 0;
    const sectionEnd = lineEnd < starts.length ? starts[lineEnd] : text.length;
    const inlineTokens = tokens.filter(
      (t) => !isBlockToken(t) && t.start >= sectionStart && t.end <= sectionEnd,
    );
    if (inlineTokens.length === 0) {
      await normalizeTableSection(plugin, el, ctx, lineStart, lineEnd, text);
      return;
    }

    const sectionMd = text.slice(sectionStart, sectionEnd);
    const sourcePath = ctx.sourcePath || '';
    el.empty();
    const wrapper = document.createElement('div');
    wrapper.className = 'shion-tag-render';
    el.appendChild(wrapper);
    await renderMixedMarkdown(plugin, wrapper, sectionMd, sourcePath, ctx);
  };
}

/**
 * If this section's raw markdown contains a table glued to a paragraph line,
 * rebuild the section from markdown with the blank line inserted.
 */
async function normalizeTableSection(
  plugin: ShionPluginLike,
  el: HTMLElement,
  ctx: MarkdownPostProcessorContext,
  lineStart: number,
  lineEnd: number,
  text: string,
): Promise<void> {
  if (!text.includes('|')) return;
  const starts = lineIndex(text)!;
  const sectionStart = starts[lineStart - 1] ?? 0;
  const sectionEnd = lineEnd < starts.length ? starts[lineEnd] : text.length;
  const sectionMd = text.slice(sectionStart, sectionEnd);
  const normalized = normalizeUnspacedTables(sectionMd);
  if (normalized === sectionMd) return;

  el.empty();
  const wrapper = document.createElement('div');
  wrapper.className = 'shion-tag-render';
  el.appendChild(wrapper);
  // renderMixedMarkdown normalizes again (idempotent) and renders markdown
  // plus any tags inside.
  await renderMixedMarkdown(plugin, wrapper, sectionMd, ctx.sourcePath || '', ctx);
}
