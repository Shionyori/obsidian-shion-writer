# Shion Writer — Obsidian Plugin

Bring the writing and reading experience of [hexo-theme-shion](https://github.com/Shionyori/hexo-theme-shion) into Obsidian. The same Markdown files need no changes, and Hexo builds them as usual.

The plugin works in two layers:

- **Rendering**: parses Hexo tag syntax (`{% note %}`, `{% image %}`, `{% tabs %}`, `{% linkCard %}`, `{% postLinkCard %}`, `{% blockquote %}`, `{% details %}`) and produces the exact same DOM as the theme plugin (`.note.note-info`, `.tabs`, `.tag-details`, `.tag-link-card`, etc.).
- **Styling**: at build time it compiles the writing-related partials from `themes/shion/src/scss` (variables / typography / post / tag / code / content-elements / katex), rewrites the selectors onto Obsidian's document scope and maps them to Obsidian's official CSS variables, then layers a hand-written Obsidian adapter on top (reading-view cards, Live Preview rendering, code block line numbers, Prism/Obsidian token colors, etc.).

## Install

```bash
npm install
npm run build          # writes dist/shion-writer/{main.js,styles.css,manifest.json,versions.json}
```

Install into a vault (`<vault>` should ideally be the blog's `source` directory — see below):

```bash
node scripts/install.mjs "D:/Project/Shionyori.github.io/source" --enable
```

Alternatively, copy the whole `dist/shion-writer/` directory into `<vault>/.obsidian/plugins/shion-writer/` and enable it under Settings → Community plugins in Obsidian.

### Use `source/` as the vault root

Opening the vault on the blog's `source/` directory is recommended: images and posts are both inside the vault, and Obsidian resolves `/images/...` paths on its own.

Using `source/_posts` as the vault also works. For any `/images/...` path not found inside the vault, the plugin looks one level up (i.e. `source/images/...`) and loads it through Obsidian's `app://` resource protocol, so `{% image %}` and `{% postLinkCard %}` cover thumbnails display correctly. This requires the desktop app; if the `/images/...` files are not in the vault's parent directory, they still cannot be loaded.

> Opening a vault on `source/` creates `source/.obsidian/`. To keep it out of the blog repo, add `.obsidian/` to `.gitignore` or use a separate Obsidian profile.

### Standalone CSS snippet (optional)

`dist/shion-blog.css` has the same content as the plugin's `styles.css` and can be dropped into `<vault>/.obsidian/snippets/` as a CSS snippet you can toggle (for example to isolate conflicts with a community theme, or to apply the typography only in reading view). The plugin already loads the full stylesheet automatically, so no snippet is needed for normal use.

## Features

### Hexo tag syntax

| Syntax | Reading view | Live Preview | Source mode |
|---|---|---|---|
| `{% note info/warning/success/danger %}` | Full box (icon, left border, colors) | Inline-level box by default, editable in place; expands to source when the cursor is on the marker line. Can be turned off in settings to show plain source | Raw text |
| `{% image %}` (src/alt/caption/size/align/nozoom/inline) | Full `<figure>` render; `/images/...` resolves to the vault or the parent `source/images/` | Same `<figure>` widget by default (click to edit source) | Raw text |
| `{% details "title" %}` | Native `<details>` collapsible panel | Same `<details>` block widget by default (click summary to expand, click body to edit source) | Raw text |
| `{% blockquote "author" "source" %}` | Blockquote plus author footnote | Same `.styled-blockquote` block widget by default (click body to edit source) | Raw text |
| `{% tabs %}` / `<!-- tab X -->` | Real, clickable tabs | Same switchable tabs widget by default (click content area to edit source) | Raw text |
| `{% linkCard %}` / `{% postLinkCard %}` | Cards; post cards are clickable | Same card widget by default | Raw text |
| `==mark==` / KaTeX / plain Markdown | Native support plus theme styles | Native support plus theme styles | Native support |
| Table directly after a paragraph (no blank line before the header row) | A blank line is inserted in memory and the table re-rendered (document untouched) | Read-only preview widget (click to edit source) | Raw text |

Code samples are ignored and never rendered as tags, including the syntax samples placed in ```` ```njk ```` blocks in demo posts. The same applies to inline code.

### Theme styles

| Item | Reading view | Live Preview | Source mode |
|---|---|---|---|
| Note properties (Properties panel) | Keeps Obsidian's property UI and editing, restyled as a theme-colored card (accent left border, theme font, theme-colored tag pills) | Same (top of the card) | Hidden (Obsidian default) |
| Font / size / line height (LXGW WenKai, 15px base, 17px/1.75 reading) | ✅ | ✅ | ✅ |
| Light / dark colors (Obsidian `theme-dark` ↔ theme dark palette) | ✅ | ✅ | ✅ |
| Body elements (blue-purple strong, gold mark, manual strikethrough del, kbd, dl, footnotes, selection, link underline and external ↗) | ✅ | ✅ (approximated with the matching CM classes) | Partial |
| Code blocks (colors / radius / border / copy button / line numbers) | ✅ (line-number gutter injected after Prism highlighting) | ✅ (CSS counter line numbers) | No line numbers |
| Paper card background, 960px container width, dark mode | ✅ | ✅ | ✅ |

## Settings

| Setting | Default | Description |
|---|---|---|
| Render tags in reading view | On | Render tags in the reading view. |
| Render tags in Live Preview | On | Master switch for Live Preview rendering; when off, every tag is shown as plain source text. |
| Live Preview: render note boxes | On | Draw `{% note %}` as boxes in Live Preview; when off, show source text (with lightly styled markers). |
| Live Preview: render tabs / details / blockquote | On | Render interactive block widgets matching the reading view; when off, show raw source text. |
| Live Preview: render image / link cards | On | Render image / card widgets matching the reading view; when off, show raw source text. |
| Line numbers | On | Code block line numbers (reading view + Live Preview). |
| Load LXGW WenKai from ZeoSeven | On | Load the same LXGW WenKai web font as the blog; when off, use a locally installed font (or the fallback) only. |

## Development

| Command | Purpose |
|---|---|
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Bundle the plugin and generate `styles.css` from the theme SCSS |
| `npm test` | `node:test`: parser / LP model / build output / DOM-mocked plugin tests |
| `npm run build:css` | Regenerate styles only (run after changing the theme SCSS) |
| `npm run verify:visual` | Check computed styles and take screenshots with headless Edge/Chrome plus the real Obsidian `app.css` (optional) |

The theme SCSS path defaults to `D:/Project/Shionyori.github.io/themes/shion/src/scss` and can be overridden with an environment variable:

```bash
SHION_THEME_SCSS=/path/to/hexo-theme-shion/src/scss npm run build:css
```

### Project layout

```
src/
  parser.ts              # Pure TS: tag parsing, argument parsing, code block masking, tab splitting
  dom.ts                 # DOM builder matching the theme
  paths.ts               # /images path resolution, postLinkCard post lookup
  reading.ts             # Reading view post-processor (assembles tags across sections)
  lp-model.ts            # Live Preview decoration computation (pure functions, easy to test)
  livepreview.ts         # CodeMirror 6 ViewPlugin / Widget
  code-languages.ts      # Code fence language alias normalization
  fonts.ts               # ZeoSeven font stylesheet fetch and URL rewriting
  types.ts               # Settings shape and defaults
  main.ts                # Plugin entry, settings, scope classes, code block line numbers
  obsidian-overrides.css # Obsidian adapter styles
scripts/
  build.mjs              # esbuild bundling
  build-css.mjs          # SCSS → scoped CSS build
  install.mjs            # Install into a vault
  visual-check.mjs       # Headless browser visual check
test/                    # node:test tests
dist/
  shion-writer/          # Installable plugin directory
  shion-blog.css         # Standalone snippet version
```
