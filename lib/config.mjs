/**
 * Reads site.config.mjs and fills in defaults, so every field in that file is
 * optional. Nothing else in the generator reads site.config.mjs directly.
 */

import path from 'node:path';

const DEFAULT_CATEGORIES = {
  canonical: { label: 'Docs', tone: 'canonical', blurb: '' },
};

const DEFAULT_IGNORE = [
  '.git',
  '.github',
  'node_modules',
  'dist',
  'build',
  '.DS_Store',
];

/** First `# Heading` of a source file, used to infer the site title. */
function firstHeading(source) {
  const match = String(source || '').match(/^#\s+(.+?)\s*$/m);
  return match ? match[1].replace(/[`*]/g, '').trim() : null;
}

export function resolveConfig(raw, { rootDir, generatorDir, homeSource }) {
  const site = raw.site || {};
  const base = (site.base || '/').endsWith('/') ? site.base || '/' : `${site.base}/`;

  const title =
    site.title ||
    firstHeading(homeSource) ||
    path
      .basename(rootDir)
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (char) => char.toUpperCase());

  const categories =
    raw.categories && Object.keys(raw.categories).length ? raw.categories : DEFAULT_CATEGORIES;

  const defaultCategory =
    raw.defaultCategory && categories[raw.defaultCategory]
      ? raw.defaultCategory
      : Object.keys(categories)[0];

  const ignore = new Set(raw.ignore ? Array.from(raw.ignore) : DEFAULT_IGNORE);

  // The generator lives inside the documentation repository; never scan it,
  // whatever the folder is called.
  const generatorName = path.relative(rootDir, generatorDir);
  const selfIgnored = generatorName && !generatorName.startsWith('..') ? generatorName.split(path.sep)[0] : null;
  if (selfIgnored) ignore.add(selfIgnored);

  const groups =
    Array.isArray(raw.groups) && raw.groups.length
      ? raw.groups
      : [{ id: 'all', label: '', members: [], auto: 'numbered', fallback: true }];

  // Exactly one group must absorb unclaimed entries.
  if (!groups.some((group) => group.fallback)) {
    groups[groups.length - 1] = { ...groups[groups.length - 1], fallback: true };
  }

  return {
    rootDir,
    generatorDir,
    base,
    title,
    subtitle: site.subtitle || '',
    brandMark: (site.brandMark || title.trim().charAt(0) || '?').slice(0, 2).toUpperCase(),
    brandColor: site.brandColor || '#2563eb',
    lang: site.lang || 'en',
    noindex: site.noindex !== false,
    categories,
    defaultCategory,
    categoryByFolder: raw.categoryByFolder || {},
    groups,
    ignore,
  };
}
