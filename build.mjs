#!/usr/bin/env node
/**
 * Builds a documentation hub from a repository of Markdown files.
 *
 * Reads every Markdown file under the documentation root and emits a static
 * site: one HTML page per document, a generated search index, and vendored
 * assets. No documentation content is stored in this codebase — drop this
 * folder into any docs repository and adjust site.config.mjs.
 *
 * The documentation root defaults to this folder's parent. Override with
 * DOCS_ROOT=/path/to/docs or --root=/path/to/docs.
 *
 * Configuration is read from `docs-hub.config.mjs` in the documentation root if
 * present, otherwise from `site.config.mjs` here. Keeping the config in the docs
 * repository is what lets this folder be a pristine git submodule.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scanRepository } from './lib/content.mjs';
import { createRenderer, renderDocument } from './lib/markdown.mjs';
import { renderPage } from './lib/template.mjs';
import { normalizeForSearch } from './lib/slug.mjs';
import { resolveConfig } from './lib/config.mjs';

const siteDir = path.dirname(fileURLToPath(import.meta.url));

/**
 * Where the documentation lives.
 *
 * Normally this folder sits inside a documentation repository (as `site/`), so
 * the docs are its parent. But when the generator is checked out as its own
 * repository — `.git` is a real directory here — the parent is somebody's
 * unrelated projects folder, and scanning it would be nonsense. In that case
 * fall back to the bundled example-docs.
 *
 * A git submodule leaves `.git` as a *file* (a gitlink), which correctly reads
 * as "nested inside a docs repository".
 */
function defaultDocsRoot() {
  const gitPath = path.join(siteDir, '.git');
  const standalone = fs.existsSync(gitPath) && fs.statSync(gitPath).isDirectory();
  if (standalone) {
    const examples = path.join(siteDir, 'example-docs');
    if (fs.existsSync(examples)) return examples;
  }
  return path.join(siteDir, '..');
}

const rootFlag = process.argv.find((argument) => argument.startsWith('--root='));
export const rootDir = path.resolve(
  rootFlag ? rootFlag.slice('--root='.length) : process.env.DOCS_ROOT || defaultDocsRoot(),
);
export const outDir = path.join(siteDir, 'dist');

/**
 * Config lives with the documentation when possible, so a submodule checkout of
 * this generator stays unmodified and can be updated with a plain `git pull`.
 */
const externalConfigPath = path.join(rootDir, 'docs-hub.config.mjs');
export const configPath = fs.existsSync(externalConfigPath)
  ? externalConfigPath
  : path.join(siteDir, 'site.config.mjs');
export const rawConfig = await import(pathToFileURL(configPath).href);

const MAX_SECTION_CHARS = 1600;

function emptyDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function writeFile(target, contents) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, contents);
}

/** Breadcrumb trail for a document, derived from its position in the nav tree. */
function trailFor(doc, navGroups) {
  for (const group of navGroups) {
    for (const node of group.items) {
      const found = walk(node, doc, []);
      if (found) return found;
    }
  }
  return [];
}

function walk(node, doc, acc) {
  if (node.type === 'doc') {
    if (node.relPath === doc.relPath) return [...acc, { label: node.title, url: node.url }];
    return null;
  }
  const here = [...acc, { label: node.title, url: node.url }];
  if (node.overview && node.overview.relPath === doc.relPath) return here;
  for (const child of node.children) {
    const found = walk(child, doc, here);
    if (found) return found;
  }
  return null;
}

export function build({ quiet = false } = {}) {
  const started = Date.now();
  const warnings = [];

  const homePath = path.join(rootDir, 'README.md');
  const config = resolveConfig(rawConfig, {
    rootDir,
    generatorDir: siteDir,
    homeSource: fs.existsSync(homePath) ? fs.readFileSync(homePath, 'utf8') : null,
  });
  const base = config.base;

  const { navGroups, docs, docsByPath } = scanRepository(rootDir, config);
  if (!docs.length) {
    throw new Error(`No Markdown files found under ${rootDir}. Is DOCS_ROOT correct?`);
  }
  const md = createRenderer({
    docsByPath,
    base,
    onWarning: (message) => warnings.push(message),
  });

  emptyDir(outDir);

  const buildTime = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const searchIndex = [];
  const anchorsByUrl = new Map();
  const anchorRefs = [];
  let diagramCount = 0;

  for (const doc of docs) {
    const { html, headings, sections } = renderDocument(md, doc);
    const hasMermaid = html.includes('class="mermaid"');
    if (hasMermaid) diagramCount += 1;

    const page = renderPage({
      doc,
      html,
      headings,
      navGroups,
      trail: trailFor(doc, navGroups),
      config,
      hasMermaid,
      buildTime,
    });

    writeFile(path.join(outDir, doc.outFile), page);

    anchorsByUrl.set(doc.url, new Set(headings.map((heading) => heading.id)));
    for (const match of html.matchAll(/href="([^"]*#[^"]+)"/g)) {
      const [target, hash] = match[1].split('#');
      anchorRefs.push({ from: doc, target: target || doc.url, hash });
    }

    for (const section of sections) {
      const text = section.text.slice(0, MAX_SECTION_CHARS);
      if (!text && !section.id) continue;
      searchIndex.push({
        u: doc.url,
        d: doc.title,
        c: doc.category,
        h: section.heading || doc.title,
        a: section.id,
        t: text,
        n: normalizeForSearch(`${section.heading} ${text}`),
      });
    }
  }

  // Cross-check every "#section" link against the anchors that were actually generated.
  for (const ref of anchorRefs) {
    const anchors = anchorsByUrl.get(ref.target);
    if (!anchors) continue; // external or non-document target
    if (!anchors.has(ref.hash)) {
      warnings.push(`${ref.from.relPath}: link to unknown section "${ref.target}#${ref.hash}"`);
    }
  }

  // Repositories without a root README still need a landing page: redirect to
  // the first document in navigation order.
  if (!docs.some((doc) => doc.isHome)) {
    const first = docs[0];
    writeFile(
      path.join(outDir, 'index.html'),
      `<!doctype html><meta charset="utf-8"><title>${config.title}</title>` +
        `<meta http-equiv="refresh" content="0; url=${first.url}">` +
        `<link rel="canonical" href="${first.url}">` +
        `<body><p><a href="${first.url}">Open ${config.title}</a></p></body>`,
    );
  }

  // /docs/ itself is not a document — send it to the hub home.
  writeFile(
    path.join(outDir, 'docs', 'index.html'),
    `<!doctype html><meta charset="utf-8"><title>${config.title}</title>` +
      `<meta http-equiv="refresh" content="0; url=${base}"><link rel="canonical" href="${base}">` +
      `<body><p><a href="${base}">Go to the documentation hub</a></p></body>`,
  );

  writeFile(
    path.join(outDir, 'search-index.json'),
    JSON.stringify(
      {
        generated: buildTime,
        base,
        categories: Object.fromEntries(
          Object.entries(config.categories).map(([key, value]) => [
            key,
            { label: value.label, tone: value.tone },
          ]),
        ),
        entries: searchIndex,
      },
      null,
      0,
    ),
  );

  // Static assets + vendored Mermaid (loaded lazily, only on pages with diagrams).
  fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true });
  for (const file of fs.readdirSync(path.join(siteDir, 'assets'))) {
    fs.copyFileSync(path.join(siteDir, 'assets', file), path.join(outDir, 'assets', file));
  }
  const mermaidSource = path.join(siteDir, 'vendor', 'mermaid.min.js');
  if (fs.existsSync(mermaidSource)) {
    fs.copyFileSync(mermaidSource, path.join(outDir, 'assets', 'mermaid.min.js'));
  } else {
    warnings.push('vendor/mermaid.min.js missing — diagrams render as plain text. Run: npm install && npm run vendor');
  }

  if (!quiet) {
    const elapsed = Date.now() - started;
    console.log(
      `✓ ${docs.length} documents from ${path.relative(process.cwd(), rootDir) || '.'}` +
        ` → ${path.relative(process.cwd(), outDir)} (${elapsed} ms)`,
    );
    console.log(`  config ${path.relative(process.cwd(), configPath)}`);
    console.log(`  ${searchIndex.length} search sections · ${diagramCount} pages with diagrams · base "${base}"`);
    for (const warning of warnings) console.warn(`  ! ${warning}`);
  }

  return { docs, warnings, navGroups };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  build();
}
