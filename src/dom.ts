/**
 * DOM builders that reproduce the HTML structure & class names of the
 * hexo-theme-shion tag plugins. Because the class names match the theme, the
 * styles generated from the theme SCSS apply unchanged.
 */
import {
  ImageArgs,
  TagToken,
  parseBlockquoteArgs,
  parseDetailsSummary,
  parseImageArgs,
  parseLinkCardArgs,
  parseNoteVariant,
  parsePostLinkCardArgs,
  parseTabBlocks,
  parseTabsActive,
} from './parser.ts';

export const LINK_CARD_ICONS = {
  external:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14 21 3"/></svg>',
  post: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>',
  github:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>',
};

export function iconForUrl(url: string): string {
  try {
    const host = new URL(url).hostname;
    if (/(^|\.)(github\.com|github\.io|githubusercontent\.com)$/i.test(host)) {
      return LINK_CARD_ICONS.github;
    }
  } catch {
    // fall through
  }
  return LINK_CARD_ICONS.external;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  attrs?: Record<string, string>,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function setIcon(slot: HTMLElement, svg: string): void {
  slot.innerHTML = svg; // trusted constant markup defined above
}

export type SrcResolver = (src: string) => string;

export interface PostCardData {
  title: string;
  url: string;
  desc: string;
  coverSrc: string;
}

export function buildImageFigure(args: ImageArgs, resolveSrc: SrcResolver): HTMLElement {
  const classes = ['image-figure', ...args.classes];
  const figure = h('figure', classes.join(' '));
  const img = h('img');
  img.setAttribute('src', resolveSrc(args.src));
  img.setAttribute('alt', args.alt);
  img.setAttribute('loading', 'lazy');
  img.setAttribute('decoding', 'async');
  if (args.classes.length) img.className = args.classes.join(' ');
  const styles: string[] = [];
  if (args.width) styles.push(`width:${args.width}px`);
  if (args.height) styles.push(`height:${args.height}px`);
  if (styles.length) img.setAttribute('style', styles.join(';'));
  figure.appendChild(img);
  if (args.caption) {
    const cap = h('figcaption');
    cap.textContent = args.caption;
    figure.appendChild(cap);
  }
  return figure;
}

export function renderImageToken(token: TagToken, resolveSrc: SrcResolver): HTMLElement {
  return buildImageFigure(parseImageArgs(token.argsTokens), resolveSrc);
}

export function buildLinkCard(token: TagToken): HTMLElement {
  const { title, url, desc } = parseLinkCardArgs(token.argsTokens);
  const a = h('a', 'tag-link-card', { href: url, target: '_blank', rel: 'noopener' });
  const icon = h('span', 'link-card-icon');
  icon.setAttribute('aria-hidden', 'true');
  setIcon(icon, iconForUrl(url));
  const body = h('span', 'link-card-body');
  const t = h('span', 'link-card-title');
  t.textContent = title;
  body.appendChild(t);
  if (desc) {
    const d = h('span', 'link-card-desc');
    d.textContent = desc;
    body.appendChild(d);
  }
  const u = h('span', 'link-card-url');
  u.textContent = url;
  body.appendChild(u);
  a.append(icon, body);
  return a;
}

export function buildPostLinkCard(data: PostCardData, open: () => void): HTMLElement {
  const a = h('a', 'tag-link-card tag-post-card', { href: '#', 'data-shion-post-link': '1' });
  if (data.coverSrc) {
    const icon = h('span', 'link-card-icon link-card-icon--cover');
    const img = h('img');
    img.setAttribute('src', data.coverSrc);
    img.setAttribute('alt', '');
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
    icon.appendChild(img);
    a.appendChild(icon);
  } else {
    const icon = h('span', 'link-card-icon');
    icon.setAttribute('aria-hidden', 'true');
    setIcon(icon, LINK_CARD_ICONS.post);
    a.appendChild(icon);
  }
  const body = h('span', 'link-card-body');
  const t = h('span', 'link-card-title');
  t.textContent = data.title;
  body.appendChild(t);
  if (data.desc) {
    const d = h('span', 'link-card-desc');
    d.textContent = data.desc;
    body.appendChild(d);
  }
  a.appendChild(body);
  a.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    open();
  });
  return a;
}

export function buildNoteShell(variant: string): HTMLElement {
  const div = h('div', `note note-${variant}`);
  return div;
}

export function buildDetailsShell(token: TagToken): {
  details: HTMLDetailsElement;
  body: HTMLDivElement;
} {
  const summaryText = parseDetailsSummary(token.argsRaw, token.argsTokens);
  const details = h('details', 'tag-details');
  const summary = h('summary');
  summary.textContent = summaryText;
  const body = h('div', 'tag-details-body');
  const inner = h('div', 'tag-details-inner');
  body.appendChild(inner);
  details.append(summary, body);
  return { details, body: inner };
}

export interface TabsResult {
  root: HTMLElement;
  panels: { label: string; body: string; container: HTMLElement }[];
}

export function buildTabsShell(token: TagToken): TabsResult {
  const activeIndex = parseTabsActive(token.argsTokens);
  const blocks = parseTabBlocks(token.content || '');
  const root = h('div', 'tabs');
  const header = h('div', 'tabs-header');
  const contentEl = h('div', 'tabs-content');
  const panels: { label: string; body: string; container: HTMLElement }[] = [];

  const buttons: HTMLButtonElement[] = [];
  blocks.forEach((block, i) => {
    const btn = h('button', `tab-btn${i === activeIndex ? ' active' : ''}`, {
      type: 'button',
      'data-tab': String(i),
    });
    btn.textContent = block.label;
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      selectTab(i);
    });
    buttons.push(btn);
    header.appendChild(btn);

    const panel = h('div', `tab-panel${i === activeIndex ? ' active' : ''}`, {
      'data-tab': String(i),
    });
    contentEl.appendChild(panel);
    panels.push({ label: block.label, body: block.body, container: panel });
  });

  function selectTab(index: number): void {
    buttons.forEach((b, i) => b.classList.toggle('active', i === index));
    panels.forEach((p, i) => p.container.classList.toggle('active', i === index));
  }

  root.append(header, contentEl);
  return { root, panels };
}

export function buildStyledBlockquote(token: TagToken): {
  quote: HTMLQuoteElement;
  footer: HTMLElement | null;
} {
  const { author, source } = parseBlockquoteArgs(token.argsTokens);
  const quote = h('blockquote', 'styled-blockquote');
  let footer: HTMLElement | null = null;
  if (author) {
    footer = h('footer', 'blockquote-footer');
    footer.appendChild(document.createTextNode(`\u2014 ${author}`));
    if (source) {
      footer.appendChild(document.createTextNode(', '));
      const cite = h('cite');
      cite.textContent = source;
      footer.appendChild(cite);
    }
  }
  return { quote, footer };
}

export function noteVariantOf(token: TagToken): string {
  return parseNoteVariant(token.argsTokens);
}

export function postSlugOf(token: TagToken): string {
  return parsePostLinkCardArgs(token.argsTokens).slug;
}
