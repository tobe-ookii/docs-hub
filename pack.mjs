#!/usr/bin/env node
/**
 * Packs the generator into a portable archive you can drop into any other
 * documentation repository.
 *
 *   npm run pack               -> docs-hub-generator.tgz next to the repository
 *   npm run pack -- --zip      -> docs-hub-generator.zip instead
 *   npm run pack -- --generic  -> ship a blank site.config.mjs instead of this
 *                                 repository's branding and group labels
 *
 * The archive contains only the generator (build scripts, lib, assets, config,
 * vendored dependencies) — never node_modules, never dist, never your docs.
 *
 * To use it elsewhere — no npm install required:
 *   tar -xzf docs-hub-generator.tgz -C /path/to/other-docs-repo
 *   cd /path/to/other-docs-repo/site && npm run dev
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const generatorDir = path.dirname(fileURLToPath(import.meta.url));
const folderName = path.basename(generatorDir);
const parentDir = path.dirname(generatorDir);
const useZip = process.argv.includes('--zip');
const generic = process.argv.includes('--generic');

const STARTER_CONFIG = `/**
 * Documentation hub configuration. Every field is optional — left as-is, the
 * generator infers the title from the root README, uses a single neutral
 * category and one ungrouped sidebar. See README.md in this folder.
 */

export const site = {
  // title: 'My Docs',
  // subtitle: 'Internal handbook',
  // brandColor: '#2563eb',
  // lang: 'en',
  // noindex: true,
  base: process.env.BASE_PATH || '/',
};

// export const categoryByFolder = { decisions: 'decision', specs: 'spec' };
// export const groups = [
//   { id: 'primary', label: 'Docs', members: ['README.md'], auto: 'numbered' },
//   { id: 'more', label: 'More', members: [], fallback: true },
// ];
`;

const INCLUDE = [
  'assets',
  'lib',
  'vendor',
  'vendor.mjs',
  'build.mjs',
  'serve.mjs',
  'pack.mjs',
  'site.config.mjs',
  'package.json',
  'package-lock.json',
  'README.md',
];

const members = INCLUDE.filter((entry) => fs.existsSync(path.join(generatorDir, entry)));
const missing = INCLUDE.filter((entry) => !members.includes(entry));

const output = path.join(parentDir, `docs-hub-generator.${useZip ? 'zip' : 'tgz'}`);
fs.rmSync(output, { force: true });

// --generic archives a blank config so another repository does not inherit this
// one's title, brand colour and group labels. Staged in a temp copy; the working
// tree is never touched.
let packDir = parentDir;
let staging = null;
if (generic) {
  staging = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-hub-pack-'));
  for (const entry of members) {
    fs.cpSync(path.join(generatorDir, entry), path.join(staging, folderName, entry), {
      recursive: true,
    });
  }
  fs.writeFileSync(path.join(staging, folderName, 'site.config.mjs'), STARTER_CONFIG);
  packDir = staging;
}

const args = members.map((entry) => `${folderName}/${entry}`);
if (useZip) {
  execFileSync('zip', ['-r', '-q', output, ...args], { cwd: packDir, stdio: 'inherit' });
} else {
  execFileSync('tar', ['-czf', output, ...args], { cwd: packDir, stdio: 'inherit' });
}
if (staging) fs.rmSync(staging, { recursive: true, force: true });

const size = (fs.statSync(output).size / 1024).toFixed(0);
console.log(`✓ ${path.relative(process.cwd(), output)} (${size} KB)`);
console.log(`  contains ${folderName}/: ${members.join(', ')}`);
console.log(`  config: ${generic ? 'blank starter (--generic)' : "this repository's site.config.mjs"}`);
if (missing.length) console.log(`  skipped (not present): ${missing.join(', ')}`);
console.log('');
console.log('  Use in another docs repository:');
console.log(`    tar -xzf ${path.basename(output)} -C /path/to/other-docs-repo`);
console.log(`    cd /path/to/other-docs-repo/${folderName} && npm run dev   # no npm install needed`);
