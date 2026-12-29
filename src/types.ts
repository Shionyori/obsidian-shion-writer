import { App, Plugin } from 'obsidian';

export interface ShionSettings {
  readingEnabled: boolean;
  livePreviewEnabled: boolean;
  /** Render note blocks as boxes in Live Preview (off = source text). */
  livePreviewNotes: boolean;
  /** Render tabs/details/blockquote widgets in Live Preview (off = source text). */
  livePreviewBlocks: boolean;
  /** Render image/link-card widgets in Live Preview (off = source text). */
  livePreviewInline: boolean;
  remoteFont: boolean;
  readingLineNumbers: boolean;
}

export const DEFAULT_SETTINGS: ShionSettings = {
  readingEnabled: true,
  livePreviewEnabled: true,
  livePreviewNotes: true,
  livePreviewBlocks: true,
  livePreviewInline: true,
  remoteFont: true,
  readingLineNumbers: true,
};

export interface ShionPluginLike extends Plugin {
  app: App;
  settings: ShionSettings;
}
