#!/usr/bin/env node
/**
 * Local preview server for the documentation hub.
 *
 *   npm run dev      build, serve on :4173, rebuild whenever Markdown changes
 *   npm run preview  serve the existing build without watching
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, outDir, rawConfig, rootDir } from './build.mjs';
import { resolveConfig } from './lib/config.mjs';

const generatorDir = path.dirname(fileURLToPath(import.meta.url));
const { ignore, base } = resolveConfig(rawConfig, { rootDir, generatorDir, homeSource: null });

const port = Number(process.env.PORT || 4173);
const watch = !process.argv.includes('--no-watch');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

build();

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);
  let pathname = decodeURIComponent(url.pathname);

  // When the site is configured for a sub-path (base: '/docs/cmp/'), serve those
  // same URLs locally, so `base` can live in the config file and the dev server
  // matches production instead of needing a build-time environment variable.
  if (base !== '/') {
    if (pathname === base.slice(0, -1)) {
      response.writeHead(301, { Location: base });
      response.end();
      return;
    }
    if (pathname === '/') {
      response.writeHead(302, { Location: base });
      response.end();
      return;
    }
    if (!pathname.startsWith(base)) {
      response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(
        `<!doctype html><meta charset="utf-8"><title>404</title>` +
          `<body style="font:15px system-ui;padding:48px"><h1>404</h1>` +
          `<p>This site is served under <code>${base}</code>.</p>` +
          `<p><a href="${base}">Go there</a></p>`,
      );
      return;
    }
    pathname = pathname.slice(base.length - 1); // keep the leading slash
  }

  const candidates = [];
  if (pathname.endsWith('/')) {
    candidates.push(path.join(outDir, pathname, 'index.html'));
  } else {
    candidates.push(path.join(outDir, pathname));
    candidates.push(path.join(outDir, `${pathname}.html`));
    candidates.push(path.join(outDir, pathname, 'index.html'));
  }

  for (const candidate of candidates) {
    if (!candidate.startsWith(outDir)) break;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const body = fs.readFileSync(candidate);
      response.writeHead(200, {
        'Content-Type': MIME[path.extname(candidate)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      response.end(body);
      return;
    }
  }

  response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  response.end(
    `<!doctype html><meta charset="utf-8"><title>404</title>` +
      `<body style="font:15px system-ui;padding:48px"><h1>404</h1>` +
      `<p>No document at <code>${pathname}</code>.</p>` +
      `<p><a href="${base}">Back to the hub</a></p>`,
  );
});

server.listen(port, () => {
  console.log(`→ http://localhost:${port}${base}${watch ? '  (watching for changes)' : ''}`);
});

if (watch) {
  let timer = null;
  const rebuild = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        build();
      } catch (error) {
        console.error('build failed:', error.message);
      }
    }, 120);
  };

  const onChange = (filename) => {
    if (!filename) return;
    const top = filename.split(path.sep)[0];
    if (ignore.has(top)) return;
    if (filename.endsWith('.md')) rebuild();
  };

  /**
   * Watches every directory individually. Needed because recursive fs.watch is
   * unavailable on Linux before Node 20 (ERR_FEATURE_UNAVAILABLE_ON_PLATFORM),
   * and on some network filesystems. Re-walks after each event so directories
   * added later are picked up too.
   */
  function watchTree(dir, watched = new Map()) {
    if (watched.has(dir)) return watched;
    let watcher;
    try {
      watcher = fs.watch(dir, (event, filename) => {
        onChange(filename);
        watchTree(rootDir, watched); // new subdirectories
      });
    } catch (error) {
      return watched; // unreadable directory: skip it rather than crash
    }
    watched.set(dir, watcher);

    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || ignore.has(entry.name)) continue;
      watchTree(path.join(dir, entry.name), watched);
    }
    return watched;
  }

  // DOCS_HUB_WATCH=flat forces the per-directory watcher.
  if (process.env.DOCS_HUB_WATCH === 'flat') {
    console.log(`  watching ${watchTree(rootDir).size} directories`);
  } else {
    try {
      fs.watch(rootDir, { recursive: true }, (event, filename) => onChange(filename));
    } catch (error) {
      if (error.code !== 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM') throw error;
      console.log(
        `  recursive watch unavailable on this platform (Node ${process.versions.node});` +
          ` watching ${watchTree(rootDir).size} directories individually`,
      );
    }
  }

  // Markdown and asset changes rebuild in place. Changes to the generator itself
  // (build.mjs / lib/*) are picked up by `node --watch`, which restarts this process.
  fs.watch(path.join(generatorDir, 'assets'), () => rebuild());
}
