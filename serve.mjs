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
import { build, outDir, rootDir } from './build.mjs';
import { resolveConfig } from './lib/config.mjs';
import * as rawConfig from './site.config.mjs';

const generatorDir = path.dirname(fileURLToPath(import.meta.url));
const { ignore } = resolveConfig(rawConfig, { rootDir, generatorDir, homeSource: null });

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
      `<p>No document at <code>${pathname}</code>.</p><p><a href="/">Back to the hub</a></p>`,
  );
});

server.listen(port, () => {
  console.log(`→ http://localhost:${port}${watch ? '  (watching for changes)' : ''}`);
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

  fs.watch(rootDir, { recursive: true }, (event, filename) => {
    if (!filename) return;
    const top = filename.split(path.sep)[0];
    if (ignore.has(top)) return;
    if (filename.endsWith('.md')) rebuild();
  });

  // Markdown and asset changes rebuild in place. Changes to the generator itself
  // (build.mjs / lib/*) are picked up by `node --watch`, which restarts this process.
  fs.watch(path.join(generatorDir, 'assets'), () => rebuild());
}
