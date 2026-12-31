import {
  Decoration,
  DecorationSet,
  EditorView,
  WidgetType,
} from '@codemirror/view';
import { EditorState, Extension, Range, StateEffect, StateField } from '@codemirror/state';
import {
  MarkdownRenderChild,
  MarkdownRenderer,
  editorInfoField,
  editorLivePreviewField,
} from 'obsidian';
import { computeLivePreviewItems, LPItem } from './lp-model.ts';
import { buildLinkCard, buildPostLinkCard, renderImageToken } from './dom.ts';
import { makeSrcResolver, openPostFile, resolvePostCard } from './paths.ts';
import { renderBlockToken } from './reading.ts';
import { ShionPluginLike } from './types.ts';

export const shionRefreshEffect = StateEffect.define<null>();

function widgetKey(item: Extract<LPItem, { kind: 'widget' }>): string {
  return [
    item.widget,
    item.token?.raw || '',
    item.markdown || '',
  ].join('|');
}

class HighlightPadWidget extends WidgetType {
  constructor(private readonly side: 'start' | 'end') {
    super();
  }

  eq(other: WidgetType): boolean {
    return other instanceof HighlightPadWidget && other.side === this.side;
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = `shion-lp-highlight-pad shion-lp-highlight-pad-${this.side}`;
    span.setAttribute('aria-hidden', 'true');
    return span;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

class ShionWidget extends WidgetType {
  private readonly key: string;

  constructor(
    private readonly item: Extract<LPItem, { kind: 'widget' }>,
    private readonly plugin: ShionPluginLike,
  ) {
    super();
    this.key = widgetKey(item);
  }

  eq(other: WidgetType): boolean {
    return other instanceof ShionWidget && other.key === this.key;
  }

  toDOM(view: EditorView): HTMLElement {
    const item = this.item;
    const sourcePath = view.state.field(editorInfoField, false)?.file?.path || '';
    const wrapper = document.createElement('span');
    wrapper.className = 'shion-lp-widget';

    switch (item.widget) {
      case 'image': {
        if (!item.token) break;
        wrapper.classList.add('shion-lp-image-widget');
        const figure = renderImageToken(
          item.token,
          makeSrcResolver(this.plugin.app, sourcePath),
        );
        const img = figure.querySelector('img');
        img?.addEventListener('load', () => view.requestMeasure());
        wrapper.appendChild(figure);
        // Clicking the preview enters the source range for editing.
        wrapper.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          view.dispatch({ selection: { anchor: item.from } });
          view.focus();
        });
        break;
      }
      case 'linkCard': {
        if (!item.token) break;
        wrapper.appendChild(buildLinkCard(item.token));
        break;
      }
      case 'postLinkCard': {
        if (!item.token) break;
        const slug = item.token.argsTokens[0] || '';
        resolvePostCard(this.plugin.app, slug, sourcePath).then((post) => {
          if (!post) {
            wrapper.textContent = `Post not found: ${slug}`;
            view.requestMeasure();
            return;
          }
          wrapper.appendChild(
            buildPostLinkCard(post, () =>
              openPostFile(this.plugin.app, post.filePath, sourcePath),
            ),
          );
          view.requestMeasure();
        });
        break;
      }
      case 'block': {
        if (!item.token) break;
        // The widget renders the reading-view component DOM (tabs, details,
        // note, blockquote), so mark it as rendered markdown too. Without
        // these classes the reading-view rules for nested content (code
        // blocks + line-number gutter, Prism tokens, copy button) do not
        // match, e.g. a code block inside tabs stacks its gutter above the
        // code instead of sitting beside it.
        wrapper.classList.add('shion-lp-block-widget', 'markdown-rendered', 'shion-doc');
        // Clicking text enters the raw markdown source (cursor inside the
        // range hides the widget). Interactive descendants keep working:
        // links navigate, tab buttons switch panels, summary toggles details.
        wrapper.addEventListener('mousedown', (ev) => {
          const target = ev.target as HTMLElement | null;
          if (target && target.closest('a, button, summary, input, label')) return;
          ev.preventDefault();
          view.dispatch({ selection: { anchor: item.from } });
          view.focus();
        });
        const token = item.token;
        void renderBlockToken(this.plugin, wrapper, token, sourcePath, null)
          .then(() => view.requestMeasure())
          .catch(() => {});
        break;
      }
      case 'table': {
        wrapper.classList.add('shion-lp-table-widget');
        const tableEl = document.createElement('div');
        wrapper.appendChild(tableEl);
        // Clicking the preview puts the cursor into the source range, which
        // reveals the editable raw table lines.
        wrapper.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          view.dispatch({ selection: { anchor: item.from } });
          view.focus();
        });
        const child = new MarkdownRenderChild(tableEl);
        void MarkdownRenderer.render(
          this.plugin.app,
          item.markdown || '',
          tableEl,
          sourcePath,
          child,
        ).then(() => view.requestMeasure());
        break;
      }
    }
    return wrapper;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

function buildDecorations(state: EditorState, plugin: ShionPluginLike): DecorationSet {
  if (!plugin.settings.livePreviewEnabled) return Decoration.none;
  if (typeof document !== 'undefined' && document.body.classList.contains('shion-plain')) {
    return Decoration.none;
  }
  const livePreview = state.field(editorLivePreviewField, false);
  if (livePreview === false) return Decoration.none;

  const text = state.doc.toString();
  if (!text) return Decoration.none;

  const selections = state.selection.ranges.map((r) => ({
    from: r.from,
    to: r.to,
  }));
  const items = computeLivePreviewItems(text, selections, {
    renderNotes: plugin.settings.livePreviewNotes,
    renderBlocks: plugin.settings.livePreviewBlocks,
    renderInline: plugin.settings.livePreviewInline,
  });
  if (items.length === 0) return Decoration.none;

  const ranges: Range<Decoration>[] = [];
  for (const item of items) {
    if (item.kind === 'line') {
      ranges.push(Decoration.line({ class: item.className }).range(item.from));
    } else if (item.kind === 'mark') {
      if (item.to > item.from) {
        ranges.push(Decoration.mark({ class: item.className }).range(item.from, item.to));
      }
    } else if (item.kind === 'hl-pad') {
      const widget = new HighlightPadWidget(item.side);
      ranges.push(
        Decoration.widget({ widget, side: item.side === 'start' ? -1 : 1 }).range(item.from),
      );
    } else if (item.kind === 'hide') {
      if (item.to > item.from) {
        ranges.push(Decoration.replace({}).range(item.from, item.to));
      }
    } else {
      if (item.to <= item.from) continue;
      const widget = new ShionWidget(item, plugin);
      const spec =
        item.widget === 'table' || item.widget === 'block'
          ? { widget, block: true }
          : { widget };
      ranges.push(Decoration.replace(spec).range(item.from, item.to));
    }
  }
  return Decoration.set(ranges, true);
}

export function createLivePreviewExtension(plugin: ShionPluginLike): Extension {
  // Must be a StateField (not a ViewPlugin): CodeMirror 6 forbids block
  // decorations (`block: true`, used by our table / details / tabs /
  // blockquote widgets) from being provided by ViewPlugins. Doing so throws
  // `RangeError: Block decorations may not be specified via plugins` once such
  // a widget enters the viewport, aborting the view update and leaving the
  // rest of the document blank.
  return StateField.define<DecorationSet>({
    create(state) {
      return buildDecorations(state, plugin);
    },
    update(deco, tr) {
      const modeChanged =
        tr.startState.field(editorLivePreviewField, false) !==
        tr.state.field(editorLivePreviewField, false);
      const forced = tr.effects.some((e) => e.is(shionRefreshEffect));
      if (tr.docChanged || tr.selection || modeChanged || forced) {
        return buildDecorations(tr.state, plugin);
      }
      return deco.map(tr.changes);
    },
    provide: (field) => EditorView.decorations.from(field),
  });
}
