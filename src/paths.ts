import { App, TFile } from 'obsidian';
import { PostCardData, SrcResolver } from './dom.ts';
import { makePostIntro } from './parser.ts';

const EXTERNAL_RE = /^(?:https?:|data:|file:|app:)/i;

/**
 * Resolve a src from blog markdown (`/images/posts/foo/bar.png`, relative or
 * absolute URL) to something Obsidian can display.
 *
 * Two location strategies are supported:
 *  1. Inside the vault (recommended: open the vault at `source/`).
 *  2. When the vault is opened at `source/_posts/` (the common case), the
 *     blog's `/images/...` paths are NOT inside the vault. Obsidian's resource
 *     protocol can still serve them: we resolve the path against the vault's
 *     parent directory (`source/images/...`) on disk and build an
 *     `app://<resourcePrefix>/<absolute path>` URL ourselves (invoking
 *     FileSystemAdapter.getResourcePath with `..` would throw "Path is
 *     outside the vault").
 */
function findAssetFile(app: App, src: string, sourcePath?: string): TFile | null {
  const clean = src.split('#')[0].split('?')[0].replace(/^\/+/, '');
  if (!clean) return null;

  let file = app.vault.getAbstractFileByPath(clean);
  if (!file && sourcePath) {
    const dir = sourcePath.includes('/') ? sourcePath.slice(0, sourcePath.lastIndexOf('/')) : '';
    if (dir) file = app.vault.getAbstractFileByPath(`${dir}/${clean}`);
  }
  if (!file) {
    const dest = app.metadataCache.getFirstLinkpathDest(clean, sourcePath || '');
    if (dest) file = dest;
  }
  if (!file) {
    const base = clean.split('/').pop();
    if (base) {
      file = app.vault.getFiles().find((f) => f.name === base) || null;
    }
  }
  return file instanceof TFile ? file : null;
}

function fileResourceUrl(app: App, file: TFile): string {
  const adapter = app.vault.adapter;
  if (typeof (adapter as any).getResourcePath === 'function') {
    return adapter.getResourcePath(file.path);
  }
  return app.vault.getResourcePath(file);
}

/** Returns true/false when fs is available, or null when it cannot be checked. */
function diskFileExists(absPath: string): boolean | null {
  try {
    const win = typeof window !== 'undefined' ? (window as any) : null;
    const req = win?.require ?? (globalThis as any).require;
    if (typeof req === 'function') {
      const fs = req('fs');
      if (typeof fs?.existsSync === 'function') return !!fs.existsSync(absPath);
    }
  } catch {
    // fall through
  }
  return null;
}

/**
 * Resolve a site-root path like `/images/...` against the parent directory of
 * the vault (e.g. vault `source/_posts`, path `source/images/...`) and turn
 * it into an Obsidian resource URL (`app://<prefix>/<encoded absolute path>`).
 */
export function resolveSiblingAssetUrl(app: App, src: string): string | null {
  const raw = src.split('#')[0].split('?')[0];
  if (!raw.startsWith('/')) return null;
  const rel = raw.replace(/^\/+/, '');
  if (!rel || rel.split('/').some((part) => part === '..')) return null;

  const adapter: any = app.vault.adapter;
  if (!adapter) return null;
  const prefix: unknown = adapter.resourcePathPrefix;
  if (typeof prefix !== 'string' || !prefix) return null;

  let base = '';
  try {
    base =
      typeof adapter.getBasePath === 'function'
        ? adapter.getBasePath()
        : typeof adapter.basePath === 'string'
          ? adapter.basePath
          : '';
  } catch {
    base = '';
  }
  if (!base) return null;

  const normalizedBase = base.replace(/\\/g, '/').replace(/\/+$/, '');
  const slash = normalizedBase.lastIndexOf('/');
  if (slash <= 0) return null;
  const parent = normalizedBase.slice(0, slash);
  const absPath = `${parent}/${rel}`;
  if (diskFileExists(absPath) === false) return null;

  try {
    const fileUrl = absPath.startsWith('/')
      ? new URL(`file://${absPath}`)
      : new URL(`file:///${absPath}`);
    let suffix: string;
    if (fileUrl.href.startsWith('file:///')) suffix = fileUrl.href.substring(8);
    else if (fileUrl.href.startsWith('file://')) suffix = '%5C%5C' + fileUrl.href.substring(7);
    else suffix = fileUrl.href;
    return prefix + suffix;
  } catch {
    return null;
  }
}

export function resolveAssetSrc(app: App, src: string, sourcePath?: string): string {
  if (!src || EXTERNAL_RE.test(src)) return src;
  const file = findAssetFile(app, src, sourcePath);
  if (file) return fileResourceUrl(app, file);
  const sibling = resolveSiblingAssetUrl(app, src);
  if (sibling) return sibling;
  return src;
}

/** Resolve only if the local file exists; external URLs pass through. */
export function resolveExistingAssetSrc(
  app: App,
  src: string,
  sourcePath?: string,
): string {
  if (!src) return '';
  if (EXTERNAL_RE.test(src)) return src;
  const file = findAssetFile(app, src, sourcePath);
  if (file) return fileResourceUrl(app, file);
  return resolveSiblingAssetUrl(app, src) ?? '';
}

export function makeSrcResolver(app: App, sourcePath?: string): SrcResolver {
  return (src: string) => resolveAssetSrc(app, src, sourcePath);
}

export interface ResolvedPost extends PostCardData {
  filePath: string;
}

/**
 * Resolve a `{% postLinkCard "slug" %}` argument to a vault markdown file.
 * Hexo uses the file name without date prefix / extension; in Obsidian that is
 * normally the file basename.
 */
export async function resolvePostCard(
  app: App,
  slug: string,
  sourcePath?: string,
): Promise<ResolvedPost | null> {
  if (!slug) return null;
  const files = app.vault.getMarkdownFiles();
  const exact = files.find((f) => f.basename === slug);
  const loose =
    exact ||
    files.find((f) => f.path === slug || f.path === `${slug}.md`) ||
    files.find((f) => f.basename.startsWith(slug)) ||
    files.find((f) => f.basename.includes(slug));
  if (!loose) return null;

  const cache = app.metadataCache.getFileCache(loose);
  const fm: Record<string, any> = cache?.frontmatter || {};
  const title = typeof fm.title === 'string' && fm.title ? fm.title : loose.basename;
  const description = typeof fm.description === 'string' ? fm.description : undefined;
  let raw = '';
  try {
    raw = await app.vault.cachedRead(loose);
  } catch {
    raw = '';
  }
  const desc = makePostIntro(description, raw, 150);
  const cover = typeof fm.cover === 'string' ? fm.cover : '';
  // Missing local cover falls back to the theme's post glyph instead of a
  // broken thumbnail.
  const coverSrc = cover ? resolveExistingAssetSrc(app, cover, loose.path) : '';
  return {
    title,
    url: loose.path,
    desc,
    coverSrc,
    filePath: loose.path,
  };
}

export function openPostFile(app: App, filePath: string, sourcePath?: string): void {
  app.workspace.openLinkText(filePath, sourcePath || '', false);
}
