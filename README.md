# docs-hub

Turn a folder of Markdown files into a documentation website — sidebar, search,
anchors and table of contents included. No framework, no database, no CMS, and
**no `npm install`**: dependencies ship vendored, so a fresh clone builds with
nothing but Node 18+.

The Markdown files are the only source of truth. Navigation, page content,
heading anchors, tables of contents and the search index are all derived from
them at build time. Nothing about your documentation lives in this codebase.

```bash
git clone https://github.com/tobe-ookii/docs-hub site && rm -rf site/.git
cd site && npm run dev            # → http://localhost:4173
```

Try it against the bundled sample first:

```bash
npm run demo                      # renders example-docs/
```

## What you get

- **Sidebar** built from the folder tree, collapsible, with the active page
  highlighted and state remembered between visits.
- **Full-text search** over every heading section — not just filenames —
  showing document, section and a highlighted snippet. Diacritic-insensitive:
  `nguon` finds `nguồn`. `⌘K` or `/` to open.
- **Stable URLs** down to the heading: `/docs/folder/page#section`, so a link to
  a specific paragraph survives.
- **Mermaid diagrams**, tables, code blocks with copy buttons, blockquotes.
- **Table of contents** per page with scroll tracking.
- **Light/dark theme**, responsive to 390px, sensible print styles.
- **Build-time link checking**: unresolved file links *and* `#section` links that
  point at headings which do not exist are reported.

## Install into a documentation repository

Put this repository in a folder next to your Markdown — `site/` by convention.

```bash
# one-off copy (simplest)
git clone --depth 1 https://github.com/tobe-ookii/docs-hub site && rm -rf site/.git

# or track upstream so you can pull updates
git submodule add https://github.com/tobe-ookii/docs-hub site
```

With a submodule, put your settings in `docs-hub.config.mjs` at the **root of your
documentation repository** rather than editing `site/site.config.mjs`. The
generator prefers that file, so the submodule stays pristine and updates are a
plain `git -C site pull`.

Your repository then looks like:

```
my-docs/
├── README.md              → /
├── 01-concepts/
│   ├── README.md          → /docs/01-concepts/
│   └── model.md           → /docs/01-concepts/model
├── decisions/
└── site/                  ← this repository
```

```bash
cd site
npm run dev        # build + serve, rebuilding as you edit
npm run build      # one-off build into site/dist

./run.sh                    # build + serve, no watching
./run.sh /docs/team/ 8080   # ...under a path prefix, on a given port
```

`site/dist` is plain static output — put it on any host that serves
`/foo/` as `/foo/index.html`. Add `site/dist/` to your `.gitignore`.

Docs somewhere else entirely:

```bash
DOCS_ROOT=/path/to/docs npm run build
node build.mjs --root=/path/to/docs
```

Serving from a sub-path (e.g. `https://host/docs/team/`) — set it in the config
file so it can never be forgotten at build time:

```js
export const site = { base: '/docs/team/' };
```

The dev server honours `base` too, so `npm run dev` serves the same URLs as
production and asset paths are wrong in neither. A one-off override is still
available with `BASE_PATH=/other/ npm run build`.

## How structure is derived

| Rule | Behaviour |
| --- | --- |
| Folders | every folder containing Markdown becomes a nav section, recursively |
| `README.md` | a folder's **Overview** page; the root one becomes the home page |
| Ordering | numeric filename prefix (`01-`, `02-`) first; otherwise the order siblings are linked from that folder's `README.md`; otherwise alphabetical |
| Titles | the first `# H1` in the file |
| Banner | a `> …` blockquote above the H1 renders as a page banner, not body text |
| Anchors | diacritic-folded slug of the heading text (`## Bối cảnh` → `#boi-canh`) |

Ordering deserves emphasis: **you control the sidebar from the docs themselves.**
Listing `- [Model](./model.md)` in a folder's README places `model.md` at that
position, so writers never touch configuration.

## Configuration

Config is read from `docs-hub.config.mjs` in your documentation root if it exists,
otherwise from `site.config.mjs` inside this folder. The build log prints which
file it used. Everything in it is optional — `export const site = {};` is valid.

```js
export const site = {
  title: 'My Docs',            // default: root README H1, else folder name
  subtitle: 'Internal handbook',
  brandMark: 'M',              // default: first letter of the title
  brandColor: '#2563eb',
  lang: 'en',
  noindex: true,               // keep an internal handbook out of search engines
  base: process.env.BASE_PATH || '/',
};

// Category badges by top-level folder.
export const categoryByFolder = { decisions: 'decision', specs: 'spec' };

// Labelled sidebar groups. `auto: 'numbered'` pulls in every NN-* entry in order;
// the `fallback` group receives whatever no other group claimed.
export const groups = [
  { id: 'primary', label: 'Docs', members: ['README.md'], auto: 'numbered' },
  { id: 'more', label: 'More', members: [], fallback: true },
];

// Folders never scanned. This repository's own folder is excluded automatically.
export const ignore = new Set(['.git', 'node_modules', 'dist']);
```

Built-in category tones: `canonical`, `brainstorm`, `decision`, `spec`,
`reference`. Add your own by defining a `.badge--<tone>` rule in
`assets/app.css`.

`site.config.mjs` is the only file that ever holds project-specific values —
`lib/config.mjs` applies the defaults above, and no other module reads it.

## Search

`npm run build` writes `dist/search-index.json`: one entry per heading section
with the document title, heading, anchor and plain text (including table cells).
The client requires every query token to appear, weights headings above body
text, and caps results per document so one page cannot flood the list.

Opening a result navigates to `…/page?q=<query>#<anchor>`, scrolls to the
heading and briefly highlights the matched words. `?search=<query>` on any page
opens the dialog pre-filled, so a search can itself be linked to.

## Layout

```
build.mjs          entry point: scan → render → write
serve.mjs          dev/preview server with rebuild-on-change
pack.mjs           portable archive (npm run pack)
run.sh             build + serve with a base path and port ($1, $2)
vendor.mjs         refreshes vendor/ from node_modules (npm run vendor)
site.config.mjs    the only project-specific file — all fields optional
lib/
  config.mjs       applies defaults to site.config.mjs
  content.mjs      repository scan → navigation tree
  markdown.mjs     markdown-it setup, anchors, link rewriting, section text
  template.mjs     page shell, sidebar, TOC, search dialog
  slug.mjs         diacritic-aware slugs and normalisation
assets/
  app.css          theme, layout, print styles
  app.js           search, scrollspy, nav state, theme, Mermaid
vendor/            markdown-it + Mermaid bundles, committed on purpose
example-docs/      sample content for `npm run demo`
```

## Vendored dependencies

`vendor/` holds upstream prebuilt bundles so this runs without a package
install — useful on locked-down machines and CI without registry access.

| File | Package | Used at |
| --- | --- | --- |
| `vendor/markdown-it.cjs` | markdown-it (MIT) | build time |
| `vendor/mermaid.min.js` | Mermaid (MIT) | browser, lazily loaded only by pages with diagrams |

To upgrade:

```bash
npm install markdown-it@latest mermaid@latest
npm run vendor      # verifies self-containment + smoke-tests, then commit
```

`npm run vendor` refuses a bundle that still requires packages from
`node_modules`, and loads the build-time bundle and renders with it before
accepting — a bad upgrade fails there rather than in someone's docs repo.

## Distributing without git

```bash
npm run pack                 # → ../docs-hub-generator.tgz (~1 MB, self-contained)
npm run pack -- --generic    # ...with a blank config
npm run pack -- --zip        # ...as a zip

tar -xzf docs-hub-generator.tgz -C /path/to/docs-repo
cd /path/to/docs-repo/site && npm run dev
```

## Requirements

Node 18 or newer. `npm run dev` uses Node's `--watch`; everything else runs on
plain `node build.mjs`.

## Licence

MIT — see [LICENSE](./LICENSE). Bundled dependencies keep their own MIT licences,
noted in `vendor/README.md`.
