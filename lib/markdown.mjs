/**
 * Markdown rendering: heading anchors, TOC data, Mermaid passthrough,
 * internal-link rewriting and per-section plaintext extraction for search.
 */

import path from 'node:path';
import { createRequire } from 'node:module';
import { Slugger, slugify } from './slug.mjs';

// markdown-it is vendored (see vendor/README.md) so the generator runs without
// `npm install`. The bundle is CommonJS, hence createRequire rather than import.
const MarkdownIt = createRequire(import.meta.url)('../vendor/markdown-it.cjs');

const escapeHtml = (text) =>
  String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Plain text of an inline token, ignoring markup and HTML. */
function inlineText(token) {
  if (!token.children) return token.content || '';
  return token.children
    .filter((child) => child.type === 'text' || child.type === 'code_inline')
    .map((child) => child.content)
    .join('')
    .trim();
}

export function createRenderer({ docsByPath, base, onWarning }) {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: false });

  // --- heading ids, TOC entries and section plaintext -----------------------
  md.core.ruler.push('docs_anchors', (state) => {
    const env = state.env;
    const slugger = new Slugger();
    const headings = [];
    const sections = [];

    let current = { id: '', heading: env.docTitle || '', level: 1, parts: [] };
    let skipNextInline = false;

    const flush = () => {
      const text = current.parts.join(' ').replace(/\s+/g, ' ').trim();
      if (text || current.id) {
        sections.push({ id: current.id, heading: current.heading, level: current.level, text });
      }
    };

    for (let index = 0; index < state.tokens.length; index += 1) {
      const token = state.tokens[index];
      if (token.type === 'heading_open') {
        const inline = state.tokens[index + 1];
        const text = inlineText(inline);
        const level = Number(token.tag.slice(1));
        const id = slugger.slug(text);
        token.attrSet('id', id);
        headings.push({ level, text, id });

        flush();
        current = { id, heading: text, level, parts: [] };
        skipNextInline = true;

        const anchor = new state.Token('html_inline', '', 0);
        anchor.content = `<a class="heading-anchor" href="#${id}" aria-label="Link to this section">#</a>`;
        inline.children.push(anchor);
        continue;
      }

      if (token.type === 'inline') {
        if (skipNextInline) {
          skipNextInline = false;
          continue;
        }
        const text = inlineText(token);
        if (text) current.parts.push(text);
        continue;
      }

      if (token.type === 'fence') {
        const language = (token.info || '').trim().split(/\s+/)[0];
        if (language !== 'mermaid') current.parts.push(token.content);
      }
    }

    flush();
    env.headings = headings;
    env.sections = sections;
  });

  // --- Mermaid + code blocks ------------------------------------------------
  md.renderer.rules.fence = (tokens, index) => {
    const token = tokens[index];
    const language = (token.info || '').trim().split(/\s+/)[0] || 'text';
    if (language === 'mermaid') {
      return `<figure class="diagram"><pre class="mermaid">${escapeHtml(token.content)}</pre></figure>\n`;
    }
    return (
      `<div class="code-block" data-lang="${escapeHtml(language)}">` +
      `<button class="code-copy" type="button" aria-label="Copy code">Copy</button>` +
      `<pre><code class="language-${escapeHtml(language)}">${escapeHtml(token.content)}</code></pre>` +
      `</div>\n`
    );
  };

  // --- tables scroll horizontally instead of breaking the layout ------------
  md.renderer.rules.table_open = () => '<div class="table-wrap"><table>\n';
  md.renderer.rules.table_close = () => '</table></div>\n';

  // --- internal links resolve to site URLs ----------------------------------
  const defaultLink =
    md.renderer.rules.link_open ||
    ((tokens, index, options, env, self) => self.renderToken(tokens, index, options));

  md.renderer.rules.link_open = (tokens, index, options, env, self) => {
    const token = tokens[index];
    const href = token.attrGet('href') || '';
    const resolved = resolveLink(href, env.relPath, { docsByPath, base });

    if (resolved.href !== href) token.attrSet('href', resolved.href);
    if (resolved.external) {
      token.attrSet('target', '_blank');
      token.attrSet('rel', 'noopener noreferrer');
      token.attrJoin('class', 'external-link');
    }
    if (resolved.missing) {
      token.attrJoin('class', 'link-missing');
      token.attrSet('title', `Unresolved link target: ${href}`);
      if (onWarning) onWarning(`${env.relPath}: unresolved link -> ${href}`);
    }
    return defaultLink(tokens, index, options, env, self);
  };

  return md;
}

/**
 * markdown-it percent-encodes link hrefs, so a link to a non-ASCII heading
 * arrives as "#b%E1%BB%91i-c%E1%BA%A3nh". Slugifying that verbatim would produce
 * "b-e1-bb-91i-...", so decode first.
 */
function hashSlug(rawHash) {
  let text = rawHash;
  try {
    text = decodeURIComponent(rawHash);
  } catch (error) {
    // Malformed escape sequence: fall back to the raw text.
  }
  return slugify(text);
}

/** Maps a Markdown-relative href onto a site URL. */
export function resolveLink(href, fromRelPath, { docsByPath, base }) {
  if (!href) return { href };
  if (/^(https?:|mailto:|tel:|ftp:)/i.test(href)) return { href, external: true };
  if (href.startsWith('#')) return { href: `#${hashSlug(href.slice(1))}` };
  if (href.startsWith('/')) return { href };

  const [rawPath, rawHash] = href.split('#');
  const hash = rawHash ? `#${hashSlug(rawHash)}` : '';
  if (!rawPath) return { href: hash };

  const fromDir = path.posix.dirname(fromRelPath.split(path.sep).join('/'));
  const target = path.posix.normalize(path.posix.join(fromDir === '.' ? '' : fromDir, rawPath));

  const candidates = [
    target,
    `${target.replace(/\/$/, '')}/README.md`,
    `${target}.md`,
  ];

  for (const candidate of candidates) {
    const doc = docsByPath.get(candidate.replace(/^\.\//, ''));
    if (doc) return { href: `${doc.url}${hash}` };
  }

  // Non-Markdown asset that still lives in the repo: leave the path alone.
  if (!/\.md$/i.test(rawPath)) return { href };
  return { href, missing: true };
}

/** Renders one document. Returns `{ html, headings, sections }`. */
export function renderDocument(md, doc) {
  const env = { relPath: doc.relPath, docTitle: doc.title };
  const html = md.render(doc.source, env);
  return { html, headings: env.headings || [], sections: env.sections || [] };
}
