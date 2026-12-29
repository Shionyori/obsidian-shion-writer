import { App, MarkdownView, Plugin, PluginSettingTab, Setting, requestUrl } from 'obsidian';
import { normalizeCodeBlockLanguages } from './code-languages.ts';
import { SHION_FONT_URL, inlineFontCss } from './fonts.ts';
import { createReadingPostProcessor } from './reading.ts';
import { createLivePreviewExtension, shionRefreshEffect } from './livepreview.ts';
import { DEFAULT_SETTINGS, ShionPluginLike, ShionSettings } from './types.ts';

const FONT_STYLE_ID = 'shion-writer-font';

class CodeLineNumberManager {
  private scheduled = false;
  private retryTimers = new WeakMap<HTMLElement, number>();
  private observer: MutationObserver | null = null;

  constructor(private readonly plugin: ShionWriterPlugin) {}

  start(): void {
    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(document.body, { childList: true, subtree: true });
    this.schedule();
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
  }

  schedule(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    window.setTimeout(() => {
      this.scheduled = false;
      this.processAll();
    }, 60);
  }

  processAll(): void {
    if (
      !this.plugin.settings.readingEnabled ||
      !this.plugin.settings.readingLineNumbers ||
      document.body.classList.contains('shion-plain')
    ) {
      return;
    }
    const codes = document.querySelectorAll<HTMLElement>('.shion-doc pre > code');
    codes.forEach((code) => this.processCode(code));
  }

  private processCode(code: HTMLElement): void {
    const pre = code.parentElement;
    if (!pre || pre.classList.contains('shion-has-ln')) return;
    if (code.querySelector('.shion-code-line')) return;
    const hasLanguage = /\blanguage-/.test(code.className);
    if (hasLanguage && !code.classList.contains('is-loaded')) {
      // Wait for Obsidian's Prism post-processor (async lazy load).
      if (!this.retryTimers.has(code)) {
        let tries = 0;
        const tick = () => {
          tries++;
          if (!code.isConnected) {
            this.retryTimers.delete(code);
            return;
          }
          if (code.classList.contains('is-loaded')) {
            this.retryTimers.delete(code);
            this.processCode(code);
            return;
          }
          if (tries > 40) {
            this.retryTimers.delete(code);
            this.processCode(code);
            return;
          }
          const id = window.setTimeout(tick, 100);
          this.retryTimers.set(code, id);
        };
        const id = window.setTimeout(tick, 100);
        this.retryTimers.set(code, id);
      }
      return;
    }
    if (!code.textContent || !code.textContent.trim()) return;
    this.wrapCodeBlock(code, pre);
  }

  private wrapCodeBlock(code: HTMLElement, pre: HTMLElement): void {
    interface Token {
      text: string;
      cls: string;
    }
    const lines: Token[][] = [[]];

    const walk = (node: Node, clsChain: string): void => {
      if (node.nodeType === Node.TEXT_NODE) {
        const parts = (node.textContent || '').split('\n');
        parts.forEach((part, idx) => {
          if (idx > 0) lines.push([]);
          if (part) lines[lines.length - 1].push({ text: part, cls: clsChain });
        });
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as HTMLElement;
      if (el.tagName === 'BR') {
        lines.push([]);
        return;
      }
      const own = el.className && typeof el.className === 'string' ? el.className : '';
      const next = own ? (clsChain ? `${clsChain} ${own}` : own) : clsChain;
      el.childNodes.forEach((child) => walk(child, next));
    };

    code.childNodes.forEach((child) => walk(child, ''));

    // A trailing line often comes from a final newline; drop it if empty.
    if (lines.length > 1 && lines[lines.length - 1].length === 0) lines.pop();
    if (lines.length === 0) return;

    const frag = document.createDocumentFragment();
    for (const tokens of lines) {
      const lineEl = document.createElement('span');
      lineEl.className = 'shion-code-line';
      for (const token of tokens) {
        if (token.cls) {
          const span = document.createElement('span');
          span.className = token.cls;
          span.textContent = token.text;
          lineEl.appendChild(span);
        } else {
          lineEl.appendChild(document.createTextNode(token.text));
        }
      }
      frag.appendChild(lineEl);
    }
    code.replaceChildren(frag);

    const gutter = document.createElement('span');
    gutter.className = 'shion-code-gutter';
    gutter.setAttribute('aria-hidden', 'true');
    gutter.textContent = lines.map((_, i) => String(i + 1)).join('\n');
    pre.insertBefore(gutter, code);
    pre.classList.add('shion-has-ln');
  }
}

export default class ShionWriterPlugin extends Plugin implements ShionPluginLike {
  settings: ShionSettings = { ...DEFAULT_SETTINGS };
  private codeLineNumbers: CodeLineNumberManager | null = null;
  private scopeTimer: number | null = null;
  private scopeObserver: MutationObserver | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    // Normalise code fence language aliases (e.g. ```C++ -> language-cpp)
    // before Obsidian's Prism post-processor runs at sortOrder 100.
    this.registerMarkdownPostProcessor((el) => {
      normalizeCodeBlockLanguages(el);
    }, -50);
    this.registerMarkdownPostProcessor(createReadingPostProcessor(this));
    this.registerEditorExtension(createLivePreviewExtension(this));

    this.addSettingTab(new ShionSettingTab(this.app, this));

    this.addCommand({
      id: 'toggle-shion-plain',
      name: 'Toggle blog look (plain Obsidian style)',
      callback: () => {
        document.body.classList.toggle('shion-plain');
        this.refreshViews();
      },
    });

    await this.applyFontLink();
    this.applyBodyClasses();

    this.app.workspace.onLayoutReady(() => {
      this.startScopeObserver();
      this.codeLineNumbers = new CodeLineNumberManager(this);
      this.codeLineNumbers.start();
      // Reading post processors re-run when views re-render after our scope
      // observer has decorated containers.
      this.refreshViews();
    });

    this.registerEvent(
      this.app.workspace.on('layout-change', () => this.scheduleScopes()),
    );
    this.registerEvent(
      this.app.workspace.on('active-leaf-change', () => this.scheduleScopes()),
    );
  }

  onunload(): void {
    this.scopeObserver?.disconnect();
    this.scopeObserver = null;
    if (this.scopeTimer !== null) window.clearTimeout(this.scopeTimer);
    this.codeLineNumbers?.stop();
    this.codeLineNumbers = null;
    document.getElementById(FONT_STYLE_ID)?.remove();
    document.body.classList.remove('shion-no-line-numbers');
  }

  async loadSettings(): Promise<void> {
    const data = (await this.loadData()) as Partial<ShionSettings> | null;
    this.settings = { ...DEFAULT_SETTINGS, ...(data || {}) };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    await this.applyFontLink();
    this.applyBodyClasses();
    this.refreshViews();
  }

  private fontRequestToken = 0;

  async applyFontLink(): Promise<void> {
    const token = ++this.fontRequestToken;
    document.getElementById(FONT_STYLE_ID)?.remove();
    if (!this.settings.remoteFont) return;
    try {
      // Obsidian's CSP blocks cross-origin <link rel=stylesheet> (only
      // fonts.googleapis.com is allowed), so fetch the blog's font CSS and
      // inject it as an inline <style> with absolute woff2 URLs.
      const res = await requestUrl({ url: SHION_FONT_URL, method: 'GET' });
      if (token !== this.fontRequestToken) return;
      if (!this.settings.remoteFont) return;
      const style = document.createElement('style');
      style.id = FONT_STYLE_ID;
      style.textContent = inlineFontCss(res.text, SHION_FONT_URL);
      document.head.appendChild(style);
    } catch (err) {
      console.warn('[shion-writer] failed to load remote LXGW WenKai CSS', err);
    }
  }

  applyBodyClasses(): void {
    document.body.classList.toggle(
      'shion-no-line-numbers',
      !this.settings.readingLineNumbers,
    );
  }

  private startScopeObserver(): void {
    this.addScopeClasses(document);
    this.scopeObserver = new MutationObserver(() => this.scheduleScopes());
    this.scopeObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  private scheduleScopes(): void {
    if (this.scopeTimer !== null) return;
    this.scopeTimer = window.setTimeout(() => {
      this.scopeTimer = null;
      this.addScopeClasses(document);
    }, 50);
  }

  private addScopeClasses(root: ParentNode): void {
    root
      .querySelectorAll<HTMLElement>(
        '.markdown-preview-view, .markdown-source-view, .markdown-rendered',
      )
      .forEach((el) => el.classList.add('shion-doc'));
    this.codeLineNumbers?.schedule();
  }

  refreshViews(): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof MarkdownView)) return;
      try {
        (view.previewMode as any)?.rerender?.(true);
      } catch {
        // ignore
      }
      try {
        const cm = (view.editor as any)?.cm;
        cm?.dispatch?.({ effects: shionRefreshEffect.of(null) });
      } catch {
        // ignore
      }
    });
    if (this.codeLineNumbers) this.codeLineNumbers.schedule();
    this.scheduleScopes();
  }
}

class ShionSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: ShionWriterPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl('h2', { text: 'Shion Writer' });
    containerEl.createEl('p', {
      text: 'Render hexo-theme-shion tag syntax and writing styles without changing documents. Open your vault at the blog\'s source/ directory so /images/... paths resolve.',
    });

    new Setting(containerEl)
      .setName('Render tags in reading view')
      .setDesc('Render {% note %}, {% tabs %}, {% details %}, {% image %}, link cards and blockquotes.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.readingEnabled).onChange(async (value) => {
          this.plugin.settings.readingEnabled = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName('Render tags in Live Preview')
      .setDesc('Master switch for tag rendering while editing. When off, all tag syntax is shown as plain source text.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.livePreviewEnabled).onChange(async (value) => {
          this.plugin.settings.livePreviewEnabled = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName('Live Preview: render note boxes')
      .setDesc('Draw {% note %} blocks as styled boxes while editing. Off shows the raw markers and content as source text.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.livePreviewNotes).onChange(async (value) => {
          this.plugin.settings.livePreviewNotes = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName('Live Preview: render tabs / details / blockquote')
      .setDesc('On (default) renders these as reading-view-style block widgets; clicking inside a block reveals raw markdown for editing. Off keeps the source text with styled markers.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.livePreviewBlocks).onChange(async (value) => {
          this.plugin.settings.livePreviewBlocks = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName('Live Preview: render image / link cards')
      .setDesc('On (default) replaces {% image %} and link-card tags with reading-view-style widgets. Off keeps the source text with styled markers.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.livePreviewInline).onChange(async (value) => {
          this.plugin.settings.livePreviewInline = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName('Line numbers')
      .setDesc('Show line numbers in code blocks (reading view + Live Preview).')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.readingLineNumbers).onChange(async (value) => {
          this.plugin.settings.readingLineNumbers = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName('Load LXGW WenKai from ZeoSeven')
      .setDesc('Loads the same web font stylesheet as the blog. Turn off to use a locally installed font only.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.remoteFont).onChange(async (value) => {
          this.plugin.settings.remoteFont = value;
          await this.plugin.saveSettings();
        }),
      );
  }
}
