/**
 * Documentation hub configuration. Every field is optional — left as-is, the
 * generator infers the title from the root README, uses a single neutral
 * category and one ungrouped sidebar. See README.md for the full reference.
 */

export const site = {
  // title: 'My Docs',
  // subtitle: 'Internal handbook',
  // brandMark: 'M',
  // brandColor: '#2563eb',
  // lang: 'en',
  // noindex: true,
  base: process.env.BASE_PATH || '/',
};

// Give top-level folders a category badge.
// export const categoryByFolder = { decisions: 'decision', specs: 'spec' };

// Split the sidebar into labelled groups.
// export const groups = [
//   { id: 'primary', label: 'Docs', members: ['README.md'], auto: 'numbered' },
//   { id: 'more', label: 'More', members: [], fallback: true },
// ];
