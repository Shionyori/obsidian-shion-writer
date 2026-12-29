/**
 * Font loading helpers.
 *
 * The blog loads LXGW WenKai via:
 *   <link rel="stylesheet" href="https://fontsapi.zeoseven.com/292/main/result.css">
 *
 * Obsidian's renderer CSP only allows remote stylesheets from
 * `https://fonts.googleapis.com` (`style-src 'self' https://fonts.googleapis.com`),
 * so injecting a `<link>` to ZeoSeven is silently blocked. Inline `<style>`
 * is allowed (`'unsafe-inline'`) and the missing font-src/default-src
 * directives do not block the woff2 files.
 *
 * Therefore: fetch the stylesheet with Obsidian's requestUrl, resolve its
 * relative font URLs (./xxx.woff2) against the stylesheet URL, and inject it
 * as an inline <style> tag.
 */
export const SHION_FONT_URL = 'https://fontsapi.zeoseven.com/292/main/result.css';

const ABSOLUTE_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

export function inlineFontCss(css: string, baseUrl: string = SHION_FONT_URL): string {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return css;
  }
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, _quote: string, rawUrl: string) => {
    const url = rawUrl.trim();
    if (!url || ABSOLUTE_URL.test(url)) return match;
    try {
      return `url("${new URL(url, base).href}")`;
    } catch {
      return match;
    }
  });
}
