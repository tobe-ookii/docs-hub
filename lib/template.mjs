/** HTML shell: sidebar, topbar, article, table of contents, search dialog. */

// All project-specific values arrive via the `config` argument (lib/config.mjs).

const escapeHtml = (text) =>
  String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const asset = (base, file) => `${base}assets/${file}`;

function categoryBadge(category, categories) {
  const meta = categories[category];
  if (!meta) return '';
  return `<span class="badge badge--${meta.tone}">${escapeHtml(meta.label)}</span>`;
}

/** True when `doc` is the active page or lives inside the active folder. */
function containsActive(node, activeDoc) {
  if (node.type === 'doc') return node.relPath === activeDoc.relPath;
  return node.flatDocs.some((doc) => doc.relPath === activeDoc.relPath);
}

function renderNavNode(node, activeDoc, depth) {
  if (node.type === 'doc') {
    const active = node.relPath === activeDoc.relPath;
    return (
      `<li class="nav-item">` +
      `<a class="nav-link${active ? ' is-active' : ''}" href="${node.url}"` +
      `${active ? ' aria-current="page"' : ''}>${escapeHtml(node.label)}</a>` +
      `</li>`
    );
  }

  const open = containsActive(node, activeDoc);
  const overviewActive = node.overview && node.overview.relPath === activeDoc.relPath;
  const children = node.children
    .map((child) => renderNavNode(child, activeDoc, depth + 1))
    .join('');
  const overviewLink =
    node.overview && node.children.length
      ? `<li class="nav-item"><a class="nav-link${overviewActive ? ' is-active' : ''}" href="${node.overview.url}"${overviewActive ? ' aria-current="page"' : ''}>Overview</a></li>`
      : '';

  const href = node.overview ? node.overview.url : node.children[0]?.url || '#';
  const hasChildren = Boolean(children || overviewLink);

  return (
    `<li class="nav-item nav-item--folder${open ? ' is-open' : ''}" data-nav-key="${escapeHtml(node.relPath)}">` +
    `<div class="nav-folder">` +
    (hasChildren
      ? `<button class="nav-toggle" type="button" aria-expanded="${open}" aria-label="Toggle ${escapeHtml(node.title)}">` +
        `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5 8 6l-4 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>` +
        `</button>`
      : `<span class="nav-toggle nav-toggle--empty" aria-hidden="true"></span>`) +
    `<a class="nav-link nav-link--folder${overviewActive ? ' is-active' : ''}" href="${href}">${escapeHtml(node.label)}</a>` +
    `</div>` +
    (hasChildren ? `<ul class="nav-children">${overviewLink}${children}</ul>` : '') +
    `</li>`
  );
}

function renderSidebar(navGroups, activeDoc) {
  return navGroups
    .map((group) => {
      const items = group.items.map((node) => renderNavNode(node, activeDoc, 0)).join('');
      return (
        `<div class="nav-group">` +
        (group.label ? `<p class="nav-group__label">${escapeHtml(group.label)}</p>` : '') +
        `<ul class="nav-list">${items}</ul>` +
        `</div>`
      );
    })
    .join('');
}

function renderToc(headings) {
  const items = headings
    .filter((heading) => heading.level >= 2 && heading.level <= 3)
    .map(
      (heading) =>
        `<li class="toc-item toc-item--h${heading.level}">` +
        `<a href="#${heading.id}" data-toc-target="${heading.id}">${escapeHtml(heading.text)}</a>` +
        `</li>`,
    )
    .join('');
  if (!items) return '';
  return (
    `<nav class="toc" aria-label="On this page">` +
    `<p class="toc__label">On this page</p>` +
    `<ul class="toc-list">${items}</ul>` +
    `</nav>`
  );
}

function renderBreadcrumb(trail) {
  if (!trail.length) return '';
  const items = trail
    .map((crumb, index) => {
      const last = index === trail.length - 1;
      if (last) return `<span aria-current="page">${escapeHtml(crumb.label)}</span>`;
      return `<a href="${crumb.url}">${escapeHtml(crumb.label)}</a><span class="crumb-sep">/</span>`;
    })
    .join('');
  return `<nav class="breadcrumb" aria-label="Breadcrumb">${items}</nav>`;
}

function renderPager(doc) {
  const link = (target, direction, label) =>
    target
      ? `<a class="pager__link pager__link--${direction}" href="${target.url}">` +
        `<span class="pager__dir">${label}</span>` +
        `<span class="pager__title">${escapeHtml(target.title)}</span></a>`
      : '<span></span>';
  if (!doc.prev && !doc.next) return '';
  return (
    `<nav class="pager" aria-label="Document navigation">` +
    link(doc.prev, 'prev', 'Previous') +
    link(doc.next, 'next', 'Next') +
    `</nav>`
  );
}

export function renderPage({ doc, html, headings, navGroups, trail, config, hasMermaid, buildTime }) {
  const { base, categories } = config;
  const meta = categories[doc.category];
  const toc = renderToc(headings);
  const siteName = [config.title, config.subtitle].filter(Boolean).join(' — ');
  const pageTitle = doc.isHome ? siteName : `${doc.title} · ${config.title}`;
  const favicon =
    `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E` +
    `%3Crect width='32' height='32' rx='7' fill='${encodeURIComponent(config.brandColor)}'/%3E` +
    `%3Ctext x='16' y='22' font-family='system-ui,sans-serif' font-size='16' font-weight='700'` +
    ` fill='white' text-anchor='middle'%3E${encodeURIComponent(config.brandMark)}%3C/text%3E%3C/svg%3E`;

  return `<!doctype html>
<html lang="${escapeHtml(config.lang)}" data-theme="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(pageTitle)}</title>
<meta name="description" content="${escapeHtml(doc.title)} — ${escapeHtml(siteName)}">
${config.noindex ? '<meta name="robots" content="noindex, nofollow">' : ''}
<link rel="icon" href="${favicon}">
<link rel="stylesheet" href="${asset(base, 'app.css')}">
<script>
  (function () {
    try {
      var stored = localStorage.getItem('docs-hub-theme');
      if (stored) document.documentElement.dataset.theme = stored;
    } catch (error) {}
  })();
</script>
</head>
<body style="--brand: ${escapeHtml(config.brandColor)}" data-base="${base}" data-doc="${escapeHtml(doc.relPath)}"${hasMermaid ? ' data-mermaid="1"' : ''}>
<a class="skip-link" href="#main">Skip to content</a>

<header class="topbar">
  <button class="icon-button menu-button" type="button" aria-label="Toggle navigation" aria-expanded="false">
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
  </button>
  <a class="brand" href="${base}">
    <span class="brand__mark">${escapeHtml(config.brandMark)}</span>
    <span class="brand__text"><strong>${escapeHtml(config.title)}</strong>${config.subtitle ? `<span>${escapeHtml(config.subtitle)}</span>` : ''}</span>
  </a>
  <button class="search-trigger" type="button" data-search-open>
    <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m13.2 13.2 3.3 3.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
    <span>Search documentation</span>
    <kbd>⌘K</kbd>
  </button>
  <button class="icon-button theme-button" type="button" aria-label="Toggle colour theme">
    <svg class="icon-sun" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="3.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M15.7 4.3l-1.4 1.4M5.7 14.3l-1.4 1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
    <svg class="icon-moon" viewBox="0 0 20 20" aria-hidden="true"><path d="M16 12.3A6.8 6.8 0 0 1 7.7 4a6.8 6.8 0 1 0 8.3 8.3Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>
  </button>
</header>

<div class="layout">
  <aside class="sidebar" id="sidebar">
    <nav class="nav" aria-label="Documentation">
      ${renderSidebar(navGroups, doc)}
    </nav>
  </aside>
  <div class="sidebar-scrim" hidden></div>

  <main class="content${toc ? '' : ' content--no-toc'}" id="main">
    <article class="doc">
      <header class="doc__header">
        ${renderBreadcrumb(trail)}
        <div class="doc__meta">
          ${categoryBadge(doc.category, categories)}
          ${meta ? `<span class="doc__blurb">${escapeHtml(meta.blurb)}</span>` : ''}
        </div>
        ${doc.banner ? `<p class="doc__banner">${escapeHtml(doc.banner)}</p>` : ''}
      </header>
      <div class="markdown" data-article>
${html}
      </div>
      ${renderPager(doc)}
      <footer class="doc__footer">
        <span>Source: <code>${escapeHtml(doc.relPath)}</code></span>
        <span>Built ${escapeHtml(buildTime)}</span>
      </footer>
    </article>
    ${toc}
  </main>
</div>

<div class="search-dialog" hidden>
  <div class="search-dialog__scrim" data-search-close></div>
  <div class="search-dialog__panel" role="dialog" aria-modal="true" aria-label="Search documentation">
    <div class="search-dialog__field">
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m13.2 13.2 3.3 3.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      <input type="search" placeholder="Search titles, headings and body text…" autocomplete="off" spellcheck="false" data-search-input aria-label="Search query">
      <button class="search-dialog__esc" type="button" data-search-close>Esc</button>
    </div>
    <div class="search-dialog__results" data-search-results></div>
    <div class="search-dialog__hint">
      <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
      <span><kbd>↵</kbd> open</span>
      <span><kbd>esc</kbd> close</span>
    </div>
  </div>
</div>

<script src="${asset(base, 'app.js')}" defer></script>
</body>
</html>
`;
}
