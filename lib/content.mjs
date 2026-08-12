/**
 * Discovers the Markdown repository and turns it into a navigation tree.
 *
 * Rules (all derived from the files themselves — nothing about the docs is
 * hardcoded here):
 *   - A folder containing Markdown becomes a navigation node.
 *   - `README.md` inside a folder is that folder's Overview page.
 *   - Ordering: numeric filename prefix (`01-`, `00.`) when present, otherwise
 *     the order the sibling is linked from the parent folder's README, otherwise
 *     alphabetical by title.
 *   - Titles come from the first `# H1` of the file.
 */

import fs from 'node:fs';
import path from 'node:path';
// Config is passed in from build.mjs (see lib/config.mjs) so this module stays
// reusable across documentation repositories.
let cfg = null;

const NUMERIC_PREFIX = /^(\d+)[._-]\s*/;

const isMarkdown = (name) => name.toLowerCase().endsWith('.md');
const isIndexFile = (name) => name.toLowerCase() === 'readme.md';

/** First `# Heading` in the source, ignoring front matter / banner blockquotes. */
function extractTitle(source, fallback) {
  const match = source.match(/^#\s+(.+?)\s*$/m);
  if (!match) return fallback;
  return match[1]
    .replace(/`/g, '')
    .replace(/\*\*/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .trim();
}

/** A leading `> ...` blockquote before the H1 is a document banner, not body copy. */
function extractBanner(source) {
  const lines = source.split('\n');
  const quoted = [];
  for (const line of lines) {
    if (line.trim() === '') {
      if (quoted.length) break;
      continue;
    }
    if (line.startsWith('>')) {
      quoted.push(line.replace(/^>\s?/, ''));
      continue;
    }
    break;
  }
  if (!quoted.length) return null;
  const text = quoted.join(' ').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  return text || null;
}

/** Strip a leading banner blockquote so it is not rendered twice. */
function stripBanner(source) {
  const lines = source.split('\n');
  let index = 0;
  while (index < lines.length && lines[index].trim() === '') index += 1;
  if (index >= lines.length || !lines[index].startsWith('>')) return source;
  while (index < lines.length && lines[index].startsWith('>')) index += 1;
  return lines.slice(index).join('\n');
}

/** Order hints: the order sibling docs/folders are linked from a folder README. */
function readOrderHints(readmeSource) {
  const hints = new Map();
  if (!readmeSource) return hints;
  const linkPattern = /\]\(\.\/([^)#\s]+)/g;
  let match;
  let position = 0;
  while ((match = linkPattern.exec(readmeSource)) !== null) {
    const target = match[1].replace(/\/$/, '');
    const key = target.split('/')[0];
    if (!hints.has(key)) hints.set(key, position++);
    const withoutIndex = target.replace(/\/README\.md$/i, '');
    if (!hints.has(withoutIndex)) hints.set(withoutIndex, position++);
  }
  return hints;
}

function prettifyName(name) {
  return name
    .replace(/\.md$/i, '')
    .replace(NUMERIC_PREFIX, '')
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Numeric prefix of a folder/file, used both for ordering and nav display. */
function numericPrefix(name) {
  const match = name.match(NUMERIC_PREFIX);
  return match ? Number(match[1]) : null;
}

/**
 * Nav label for a child page. Drops a leading "<Parent> — " that would otherwise
 * repeat the section name in the sidebar (e.g. "Guides — Installation").
 */
function navLabel(title, parentLabel) {
  if (!parentLabel) return title;
  const separator = title.match(/^([^—–:]{2,30})\s*[—–]\s+(.+)$/);
  if (!separator) return title;
  const prefix = separator[1].trim().toLowerCase();
  const parent = parentLabel.toLowerCase();
  const singular = parent.replace(/s$/, '');
  if (prefix === parent || prefix === singular || parent.startsWith(prefix)) {
    return separator[2].trim();
  }
  return title;
}

/** Category of a top-level folder, falling back to the configured default. */
function categoryFor(folderName) {
  const mapped = cfg.categoryByFolder[folderName];
  return mapped && cfg.categories[mapped] ? mapped : cfg.defaultCategory;
}

/**
 * Drops a redundant "<Site title> — " prefix from a page title used as a nav
 * label, e.g. "ACME Docs — System Overview" -> "System Overview".
 */
function stripSitePrefix(title) {
  const escaped = cfg.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return title.replace(new RegExp(`^${escaped}\\s*[—–:-]\\s*`, 'i'), '');
}

function hasMarkdown(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (cfg.ignore.has(entry.name)) continue;
    if (entry.isDirectory()) {
      if (hasMarkdown(path.join(dir, entry.name))) return true;
    } else if (isMarkdown(entry.name)) {
      return true;
    }
  }
  return false;
}

function urlFor(base, segments) {
  if (!segments.length) return base;
  return `${base}docs/${segments.join('/')}`;
}

/**
 * Recursively reads a directory into nav nodes.
 * Returns `{ nodes, docs }` where `docs` is a flat list in navigation order.
 */
function readDirectory({ absDir, relDir, rootDir, base, category, parentLabel, docs }) {
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  const indexEntry = entries.find((entry) => entry.isFile() && isIndexFile(entry.name));
  const indexSource = indexEntry
    ? fs.readFileSync(path.join(absDir, indexEntry.name), 'utf8')
    : null;
  const hints = readOrderHints(indexSource);

  const children = [];

  for (const entry of entries) {
    if (cfg.ignore.has(entry.name)) continue;
    const absPath = path.join(absDir, entry.name);
    const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      if (!hasMarkdown(absPath)) continue;
      children.push({ kind: 'dir', name: entry.name, absPath, relPath });
    } else if (isMarkdown(entry.name) && !isIndexFile(entry.name)) {
      children.push({ kind: 'doc', name: entry.name, absPath, relPath });
    }
  }

  const nodes = children.map((child) => {
    const prefix = numericPrefix(child.name);
    const hintKey = child.name.replace(/\.md$/i, '');
    const hint = hints.has(child.name)
      ? hints.get(child.name)
      : hints.has(hintKey)
        ? hints.get(hintKey)
        : null;

    if (child.kind === 'dir') {
      const childCategory = relDir ? category : categoryFor(child.name);
      const node = readFolderNode({
        absDir: child.absPath,
        relDir: child.relPath,
        rootDir,
        base,
        category: childCategory,
        name: child.name,
        docs,
      });
      return { ...node, prefix, hint };
    }

    const source = fs.readFileSync(child.absPath, 'utf8');
    const title = extractTitle(source, prettifyName(child.name));
    const segments = child.relPath.replace(/\.md$/i, '').split('/');
    const doc = {
      type: 'doc',
      relPath: child.relPath,
      absPath: child.absPath,
      source: stripBanner(source),
      banner: extractBanner(source),
      title,
      label: navLabel(title, parentLabel),
      url: urlFor(base, segments),
      outFile: path.join('docs', ...segments, 'index.html'),
      category,
      isIndex: false,
      prefix,
      hint,
    };
    return doc;
  });

  sortNodes(nodes);
  for (const node of nodes) {
    if (node.type === 'doc') docs.push(node);
    else docs.push(...node.flatDocs);
  }
  return nodes;
}

function sortNodes(nodes) {
  nodes.sort((a, b) => {
    if (a.prefix !== null && b.prefix !== null && a.prefix !== b.prefix) return a.prefix - b.prefix;
    if (a.prefix !== null && b.prefix === null) return -1;
    if (a.prefix === null && b.prefix !== null) return 1;
    const aHint = a.hint === null || a.hint === undefined ? Infinity : a.hint;
    const bHint = b.hint === null || b.hint === undefined ? Infinity : b.hint;
    if (aHint !== bHint) return aHint - bHint;
    return a.label.localeCompare(b.label);
  });
}

function readFolderNode({ absDir, relDir, rootDir, base, category, name, docs }) {
  const indexPath = path.join(absDir, 'README.md');
  const hasIndex = fs.existsSync(indexPath);
  const indexSource = hasIndex ? fs.readFileSync(indexPath, 'utf8') : '';
  const rawTitle = hasIndex ? extractTitle(indexSource, prettifyName(name)) : prettifyName(name);
  const prefix = numericPrefix(name);
  const label = prefix === null ? rawTitle : `${String(prefix).padStart(2, '0')}. ${rawTitle}`;
  const segments = relDir.split('/');
  const url = `${urlFor(base, segments)}/`;

  const folderDocs = [];
  let overview = null;

  if (hasIndex) {
    overview = {
      type: 'doc',
      relPath: relDir ? `${relDir}/README.md` : 'README.md',
      absPath: indexPath,
      source: stripBanner(indexSource),
      banner: extractBanner(indexSource),
      title: rawTitle,
      label: 'Overview',
      url,
      outFile: path.join('docs', ...segments, 'index.html'),
      category,
      isIndex: true,
      prefix: -1,
      hint: -1,
    };
    folderDocs.push(overview);
  }

  const children = readDirectory({
    absDir,
    relDir,
    rootDir,
    base,
    category,
    parentLabel: rawTitle,
    docs: folderDocs,
  });

  return {
    type: 'folder',
    name,
    relPath: relDir,
    title: rawTitle,
    label,
    url,
    category,
    overview,
    children,
    flatDocs: folderDocs,
  };
}

/** Scans the docs repository and returns `{ groups, docs, docsByPath }`. */
export function scanRepository(rootDir, config) {
  cfg = config;
  const base = config.base;
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  const topLevel = [];

  for (const entry of entries) {
    if (cfg.ignore.has(entry.name)) continue;
    const absPath = path.join(rootDir, entry.name);

    if (entry.isDirectory()) {
      if (!hasMarkdown(absPath)) continue;
      const docs = [];
      const node = readFolderNode({
        absDir: absPath,
        relDir: entry.name,
        rootDir,
        base,
        category: categoryFor(entry.name),
        name: entry.name,
        docs,
      });
      topLevel.push({ key: entry.name, node, prefix: numericPrefix(entry.name) });
      continue;
    }

    if (!isMarkdown(entry.name)) continue;

    const source = fs.readFileSync(absPath, 'utf8');
    const title = extractTitle(source, prettifyName(entry.name));
    const isHome = isIndexFile(entry.name);
    const prefix = numericPrefix(entry.name);
    const segments = entry.name.replace(/\.md$/i, '').split('/');
    const doc = {
      type: 'doc',
      relPath: entry.name,
      absPath,
      source: stripBanner(source),
      banner: extractBanner(source),
      title,
      // The repository README is the hub landing page; the sidebar shows it as "Home"
      // so a long document title does not wrap across three lines.
      label: isHome
        ? 'Home'
        : prefix === null
          ? title
          : `${String(prefix).padStart(2, '0')}. ${stripSitePrefix(title)}`,
      url: isHome ? base : urlFor(base, segments),
      outFile: isHome ? 'index.html' : path.join('docs', ...segments, 'index.html'),
      category: cfg.defaultCategory,
      isIndex: isHome,
      isHome,
      prefix: isHome ? -1 : prefix,
      hint: isHome ? -1 : null,
    };
    topLevel.push({ key: entry.name, node: doc, prefix: doc.prefix });
  }

  const claimed = new Set();
  const byKey = new Map(topLevel.map((item) => [item.key, item]));
  const built = [];

  for (const group of cfg.groups) {
    const members = [];
    for (const memberKey of group.members || []) {
      const item = byKey.get(memberKey);
      if (item && !claimed.has(memberKey)) {
        claimed.add(memberKey);
        members.push(item);
      }
    }
    if (group.auto === 'numbered') {
      const numbered = topLevel
        .filter((item) => item.prefix !== null && item.prefix >= 0 && !claimed.has(item.key))
        .sort((a, b) => a.prefix - b.prefix);
      for (const item of numbered) {
        claimed.add(item.key);
        members.push(item);
      }
    }
    built.push({ id: group.id, label: group.label, items: members, fallback: !!group.fallback });
  }

  // Entries no group named: numbered first, then alphabetically, so an unconfigured
  // repository still gets a stable, sensible sidebar.
  const leftovers = topLevel
    .filter((item) => !claimed.has(item.key))
    .sort((a, b) => {
      if (a.prefix !== null && b.prefix !== null) return a.prefix - b.prefix;
      if (a.prefix !== null) return -1;
      if (b.prefix !== null) return 1;
      return a.node.label.localeCompare(b.node.label);
    });
  if (leftovers.length) {
    const target = built.find((group) => group.fallback) || built[built.length - 1];
    target.items.push(...leftovers);
  }

  const navGroups = built
    .filter((group) => group.items.length)
    .map((group) => ({ id: group.id, label: group.label, items: group.items.map((item) => item.node) }));

  const docs = [];
  for (const group of navGroups) {
    for (const item of group.items) {
      if (item.type === 'doc') docs.push(item);
      else docs.push(...item.flatDocs);
    }
  }

  const docsByPath = new Map(docs.map((doc) => [doc.relPath, doc]));
  docs.forEach((doc, index) => {
    doc.order = index;
    doc.prev = index > 0 ? docs[index - 1] : null;
    doc.next = index < docs.length - 1 ? docs[index + 1] : null;
  });

  return { navGroups, docs, docsByPath };
}
