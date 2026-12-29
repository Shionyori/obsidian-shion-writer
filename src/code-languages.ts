/**
 * Code fence language aliases for Obsidian's Prism highlighter (reading view).
 *
 * Prism detects the language from the code element's class with
 * `/(?:^|\s)lang(?:uage)?-([\w-]+)(?=\s|$)/i`. Characters like `+` or `#`
 * break that match, so a fence like ```C++ becomes `language-C++`, Prism
 * cannot resolve it, and the block renders without any syntax highlighting
 * (and with a `language-none` class). Hexo/highlight.js accepts `C++` fine.
 *
 * Normalise these aliases in memory (never on disk) before Obsidian's Prism
 * post-processor runs. Live Preview resolves languages through CodeMirror's
 * mode table, where `C++` already matches, so this mainly fixes reading view.
 */
const LANGUAGE_ALIASES: Record<string, string> = {
  'c++': 'cpp',
  cxx: 'cpp',
  'h++': 'cpp',
  hxx: 'cpp',
  cc: 'cpp',
  'c#': 'csharp',
  cs: 'csharp',
  'f#': 'fsharp',
  fs: 'fsharp',
  asm: 'nasm',
  assembly: 'nasm',
};

/** Prism only accepts `[\w-]+` class suffixes. */
export function isPrismClassLanguage(raw: string): boolean {
  return /^[\w-]+$/.test(raw);
}

export function normalizeCodeLanguage(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  const mapped = LANGUAGE_ALIASES[trimmed.toLowerCase()];
  if (mapped) return mapped;
  return trimmed;
}

/**
 * Rewrite `language-*` classes on `<code>` elements inside `root` so Prism can
 * recognise them. Returns the list of elements that were changed.
 */
export function normalizeCodeBlockLanguages(root: ParentNode): HTMLElement[] {
  if (typeof root.querySelectorAll !== 'function') return [];
  const changed: HTMLElement[] = [];
  const codes = root.querySelectorAll<HTMLElement>('code[class*="language-"]');
  codes.forEach((code) => {
    let changedThis = false;
    const classes = Array.from(code.classList);
    for (const cls of classes) {
      if (!cls.startsWith('language-')) continue;
      const raw = cls.slice('language-'.length);
      if (!raw) continue;
      const target = normalizeCodeLanguage(raw);
      // Obsidian's Prism pipeline already lowercases safe class suffixes.
      if (target.toLowerCase() === raw.toLowerCase() && isPrismClassLanguage(raw)) {
        continue;
      }
      code.classList.remove(cls);
      code.classList.add(`language-${target}`);
      changedThis = true;
    }
    if (!changedThis) return;

    // If Prism previously highlighted/failed on this element, reset its
    // state so the Prism post-processor runs again with the fixed language.
    code.classList.remove('language-none');
    if (code.classList.contains('is-loaded')) {
      code.classList.remove('is-loaded');
    }
    changed.push(code);
  });
  return changed;
}
