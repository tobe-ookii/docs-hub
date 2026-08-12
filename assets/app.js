/* docs-hub — client behaviour.
   Search, table-of-contents scrollspy, sidebar state, theme, Mermaid. */

(function () {
  'use strict';

  var body = document.body;
  var BASE = body.dataset.base || '/';
  var NAV_STATE_KEY = 'docs-hub-nav';
  var SCROLL_KEY = 'docs-hub-scroll';
  var THEME_KEY = 'docs-hub-theme';

  var COMBINING = /[̀-ͯ]/g;

  /**
   * Diacritic-insensitive fold that is *length preserving*: character i of the
   * result always corresponds to character i of the input. Whole-string NFD
   * would shift offsets for precomposed Vietnamese letters ("ế" -> "e" + mark),
   * which breaks every index we later use to place <mark> elements.
   */
  function fold(text) {
    var input = String(text);
    var out = '';
    for (var i = 0; i < input.length; i += 1) {
      var char = input[i];
      var folded = char.normalize('NFD').replace(COMBINING, '');
      if (folded.length !== 1) folded = folded.charAt(0) || char;
      if (folded === 'đ' || folded === 'Đ') folded = 'd';
      var lowered = folded.toLowerCase();
      out += lowered.length === 1 ? lowered : folded;
    }
    return out;
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function store(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (error) {
      /* storage unavailable */
    }
  }

  function read(key) {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  /* ------------------------------------------------------------ theme */

  var themeButton = document.querySelector('.theme-button');
  if (themeButton) {
    themeButton.addEventListener('click', function () {
      var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      var current = document.documentElement.dataset.theme;
      if (current !== 'dark' && current !== 'light') current = prefersDark ? 'dark' : 'light';
      var next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      store(THEME_KEY, next);
      if (window.__renderMermaid) window.__renderMermaid(true);
    });
  }

  /* ---------------------------------------------------------- sidebar */

  var sidebar = document.getElementById('sidebar');
  var scrim = document.querySelector('.sidebar-scrim');
  var menuButton = document.querySelector('.menu-button');

  function setNavOpen(open) {
    body.classList.toggle('nav-open', open);
    if (scrim) scrim.hidden = !open;
    if (menuButton) menuButton.setAttribute('aria-expanded', String(open));
  }

  if (menuButton) {
    menuButton.addEventListener('click', function () {
      setNavOpen(!body.classList.contains('nav-open'));
    });
  }
  if (scrim) scrim.addEventListener('click', function () { setNavOpen(false); });
  setNavOpen(false);

  // Collapsed folders persist across page loads; the active branch always opens.
  var collapsed = {};
  try {
    collapsed = JSON.parse(read(NAV_STATE_KEY) || '{}') || {};
  } catch (error) {
    collapsed = {};
  }

  Array.prototype.forEach.call(document.querySelectorAll('.nav-item--folder'), function (folder) {
    var key = folder.dataset.navKey;
    var toggle = folder.querySelector('.nav-toggle');
    if (!toggle || toggle.classList.contains('nav-toggle--empty')) return;

    if (!folder.classList.contains('is-open') && collapsed[key] === false) {
      folder.classList.add('is-open');
    } else if (folder.classList.contains('is-open') && collapsed[key] === true) {
      // Keep the branch containing the current page expanded regardless.
      if (!folder.querySelector('.nav-link.is-active')) folder.classList.remove('is-open');
    }
    toggle.setAttribute('aria-expanded', String(folder.classList.contains('is-open')));

    toggle.addEventListener('click', function () {
      var open = !folder.classList.contains('is-open');
      folder.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      collapsed[key] = !open;
      store(NAV_STATE_KEY, JSON.stringify(collapsed));
    });
  });

  if (sidebar) {
    var savedScroll = sessionStorage.getItem(SCROLL_KEY);
    var activeLink = sidebar.querySelector('.nav-link.is-active');
    if (savedScroll !== null) {
      sidebar.scrollTop = Number(savedScroll);
    } else if (activeLink) {
      var offset = activeLink.offsetTop - sidebar.clientHeight / 2;
      if (offset > 0) sidebar.scrollTop = offset;
    }
    if (activeLink) {
      var top = activeLink.getBoundingClientRect().top;
      if (top < 60 || top > window.innerHeight - 40) {
        activeLink.scrollIntoView({ block: 'center' });
      }
    }
    window.addEventListener('beforeunload', function () {
      try {
        sessionStorage.setItem(SCROLL_KEY, String(sidebar.scrollTop));
      } catch (error) {}
    });
  }

  /* -------------------------------------------------------------- toc */

  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('[data-toc-target]'));
  if (tocLinks.length && 'IntersectionObserver' in window) {
    var headingMap = {};
    var headings = [];
    tocLinks.forEach(function (link) {
      var heading = document.getElementById(link.dataset.tocTarget);
      if (heading) {
        headingMap[link.dataset.tocTarget] = link;
        headings.push(heading);
      }
    });

    var visible = new Set();
    var setActive = function (id) {
      tocLinks.forEach(function (link) {
        link.classList.toggle('is-active', link.dataset.tocTarget === id);
      });
    };

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        });
        var first = headings.filter(function (heading) { return visible.has(heading.id); })[0];
        if (first) {
          setActive(first.id);
          return;
        }
        // Nothing in the band: fall back to the last heading above the viewport.
        var above = headings.filter(function (heading) {
          return heading.getBoundingClientRect().top < 120;
        });
        if (above.length) setActive(above[above.length - 1].id);
      },
      { rootMargin: '-72px 0px -70% 0px', threshold: 0 },
    );
    headings.forEach(function (heading) { observer.observe(heading); });
  }

  /* ------------------------------------------------------- code copy */

  Array.prototype.forEach.call(document.querySelectorAll('.code-copy'), function (button) {
    button.addEventListener('click', function () {
      var code = button.parentElement.querySelector('code');
      if (!code || !navigator.clipboard) return;
      navigator.clipboard.writeText(code.textContent).then(function () {
        button.textContent = 'Copied';
        setTimeout(function () { button.textContent = 'Copy'; }, 1600);
      });
    });
  });

  /* ---------------------------------------------------------- mermaid */

  if (body.dataset.mermaid === '1') {
    var script = document.createElement('script');
    script.src = BASE + 'assets/mermaid.min.js';
    script.addEventListener('load', function () {
      var api = window.mermaid;
      if (!api) return;
      var sources = [];
      Array.prototype.forEach.call(document.querySelectorAll('pre.mermaid'), function (node) {
        sources.push(node.textContent);
      });

      window.__renderMermaid = function (rerender) {
        var isDark = document.documentElement.dataset.theme === 'dark' ||
          (document.documentElement.dataset.theme !== 'light' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches);
        var styles = getComputedStyle(document.body);
        var read = function (name, fallback) {
          return (styles.getPropertyValue(name) || '').trim() || fallback;
        };
        api.initialize({
          startOnLoad: false,
          theme: 'base',
          securityLevel: 'strict',
          fontFamily: styles.fontFamily,
          themeVariables: {
            darkMode: isDark,
            background: read('--bg-subtle', '#f7f8fa'),
            primaryColor: read('--accent-soft', '#eaf0fd'),
            primaryTextColor: read('--text', '#16191d'),
            primaryBorderColor: read('--accent', '#2158d0'),
            secondaryColor: read('--bg-sunken', '#f1f3f6'),
            tertiaryColor: read('--bg', '#ffffff'),
            lineColor: read('--text-faint', '#8a929c'),
            textColor: read('--text', '#16191d'),
            mainBkg: read('--accent-soft', '#eaf0fd'),
            nodeBorder: read('--accent', '#2158d0'),
            clusterBkg: read('--bg-sunken', '#f1f3f6'),
            clusterBorder: read('--border', '#e3e6ea'),
            edgeLabelBackground: read('--bg-subtle', '#f7f8fa'),
            fontSize: '13px',
          },
          flowchart: { curve: 'basis', useMaxWidth: true, padding: 12 },
        });
        var nodes = document.querySelectorAll('pre.mermaid');
        if (rerender) {
          Array.prototype.forEach.call(nodes, function (node, index) {
            node.removeAttribute('data-processed');
            node.innerHTML = '';
            node.textContent = sources[index] || '';
          });
        }
        api.run({ nodes: nodes }).catch(function (error) {
          console.warn('mermaid render failed', error);
        });
      };
      window.__renderMermaid(false);
    });
    document.head.appendChild(script);
  }

  /* --------------------------------------------------- search engine */

  var dialog = document.querySelector('.search-dialog');
  var input = document.querySelector('[data-search-input]');
  var resultsBox = document.querySelector('[data-search-results]');
  var index = null;
  var categoryLabels = {};
  var loading = null;
  var results = [];
  var selected = 0;

  function loadIndex() {
    if (index) return Promise.resolve(index);
    if (loading) return loading;
    loading = fetch(BASE + 'search-index.json')
      .then(function (response) { return response.json(); })
      .then(function (data) {
        categoryLabels = data.categories || {};
        index = data.entries.map(function (entry) {
          return {
            url: entry.u,
            doc: entry.d,
            docNorm: fold(entry.d),
            category: entry.c,
            heading: entry.h,
            headingNorm: fold(entry.h),
            anchor: entry.a,
            text: entry.t,
            norm: entry.n,
          };
        });
        return index;
      })
      .catch(function (error) {
        console.error('search index unavailable', error);
        index = [];
        return index;
      });
    return loading;
  }

  function score(entry, tokens) {
    var total = 0;
    for (var i = 0; i < tokens.length; i += 1) {
      var token = tokens[i];
      var hit = 0;
      if (entry.docNorm.indexOf(token) !== -1) hit += 6;
      if (entry.headingNorm.indexOf(token) !== -1) hit += 10;
      var position = entry.norm.indexOf(token);
      if (position !== -1) {
        var occurrences = entry.norm.split(token).length - 1;
        hit += 3 + Math.min(occurrences, 6);
        if (position < 120) hit += 1;
      }
      if (hit === 0) return 0; // every token must appear somewhere
      total += hit;
    }
    if (!entry.anchor) total += 1; // slight boost for document intros
    return total;
  }

  function snippet(entry, tokens) {
    var haystack = fold(entry.text);
    var at = -1;
    for (var i = 0; i < tokens.length; i += 1) {
      var found = haystack.indexOf(tokens[i]);
      if (found !== -1 && (at === -1 || found < at)) at = found;
    }
    if (at === -1) at = 0;
    var start = Math.max(0, at - 80);
    var end = Math.min(entry.text.length, at + 140);
    var raw = entry.text.slice(start, end);
    if (start > 0) raw = '…' + raw;
    if (end < entry.text.length) raw = raw + '…';
    return highlight(raw, tokens);
  }

  function highlight(text, tokens) {
    var merged = matchRanges(text, tokens);
    if (!merged.length) return escapeHtml(text);

    var out = '';
    var cursor = 0;
    merged.forEach(function (range) {
      out += escapeHtml(text.slice(cursor, range[0]));
      out += '<mark>' + escapeHtml(text.slice(range[0], range[1])) + '</mark>';
      cursor = range[1];
    });
    out += escapeHtml(text.slice(cursor));
    return out;
  }

  function runSearch(query) {
    var tokens = fold(query).split(/\s+/).filter(function (token) { return token.length > 1; });
    if (!tokens.length) {
      results = [];
      renderResults('Type at least two characters to search all ' + (index ? index.length : 0) + ' sections.');
      return;
    }

    var scored = [];
    var perDoc = {};
    index.forEach(function (entry) {
      var value = score(entry, tokens);
      if (value > 0) scored.push({ entry: entry, value: value });
    });
    scored.sort(function (a, b) { return b.value - a.value; });

    results = [];
    for (var i = 0; i < scored.length && results.length < 40; i += 1) {
      var entry = scored[i].entry;
      perDoc[entry.doc] = (perDoc[entry.doc] || 0) + 1;
      if (perDoc[entry.doc] > 4) continue; // keep one document from flooding results
      results.push(entry);
    }

    selected = 0;
    if (!results.length) {
      renderResults('No matches for “' + escapeHtml(query) + '”.');
      return;
    }

    var html = results
      .map(function (entry, position) {
        var link = entry.url + (entry.anchor ? '#' + entry.anchor : '');
        return (
          '<a class="search-result' + (position === selected ? ' is-selected' : '') + '"' +
          ' href="' + escapeHtml(link) + '" data-result="' + position + '">' +
          '<span class="search-result__top">' +
          '<span class="badge badge--' + escapeHtml(entry.category) + '">' +
          escapeHtml((categoryLabels[entry.category] || {}).label || entry.category) +
          '</span>' +
          '<span class="search-result__doc">' + escapeHtml(entry.doc) + '</span>' +
          '</span>' +
          '<span class="search-result__heading">' + highlight(entry.heading, tokens) + '</span>' +
          '<span class="search-result__snippet">' + snippet(entry, tokens) + '</span>' +
          '</a>'
        );
      })
      .join('');
    resultsBox.innerHTML = html;
    bindResults(query);
  }

  function renderResults(message) {
    resultsBox.innerHTML = '<p class="search-empty">' + message + '</p>';
  }

  function bindResults(query) {
    Array.prototype.forEach.call(resultsBox.querySelectorAll('[data-result]'), function (node) {
      node.addEventListener('click', function (event) {
        event.preventDefault();
        open(Number(node.dataset.result), query);
      });
      node.addEventListener('mousemove', function () {
        setSelected(Number(node.dataset.result));
      });
    });
  }

  function setSelected(position) {
    selected = position;
    Array.prototype.forEach.call(resultsBox.querySelectorAll('[data-result]'), function (node) {
      var active = Number(node.dataset.result) === selected;
      node.classList.toggle('is-selected', active);
      if (active) node.scrollIntoView({ block: 'nearest' });
    });
  }

  function open(position, query) {
    var entry = results[position];
    if (!entry) return;
    var url = entry.url + '?q=' + encodeURIComponent(query) + (entry.anchor ? '#' + entry.anchor : '');
    var samePage = entry.url === location.pathname || entry.url === location.pathname + '/';
    if (samePage) {
      closeDialog();
      history.replaceState(null, '', url);
      applyQueryHighlight(query, entry.anchor);
    } else {
      location.href = url;
    }
  }

  function openDialog() {
    if (!dialog) return;
    dialog.hidden = false;
    body.style.overflow = 'hidden';
    input.value = '';
    renderResults('Loading index…');
    loadIndex().then(function () {
      renderResults('Search across all documents — titles, headings, body text and tables.');
    });
    input.focus();
  }

  function closeDialog() {
    if (!dialog) return;
    dialog.hidden = true;
    body.style.overflow = '';
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-search-open]'), function (node) {
    node.addEventListener('click', openDialog);
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-search-close]'), function (node) {
    node.addEventListener('click', closeDialog);
  });

  if (input) {
    var debounce = null;
    input.addEventListener('input', function () {
      var query = input.value;
      clearTimeout(debounce);
      debounce = setTimeout(function () {
        loadIndex().then(function () { runSearch(query); });
      }, 90);
    });

    input.addEventListener('keydown', function (event) {
      if (!results.length) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelected((selected + 1) % results.length);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelected((selected - 1 + results.length) % results.length);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        open(selected, input.value);
      }
    });
  }

  document.addEventListener('keydown', function (event) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) ||
      document.activeElement.isContentEditable;

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      dialog && dialog.hidden ? openDialog() : closeDialog();
      return;
    }
    if (event.key === '/' && !typing) {
      event.preventDefault();
      openDialog();
      return;
    }
    if (event.key === 'Escape' && dialog && !dialog.hidden) {
      closeDialog();
    }
  });

  /* ------------------------------------- highlight arriving from search */

  /** Merged, sorted match ranges of `tokens` inside `text`. */
  function matchRanges(text, tokens) {
    var normalized = fold(text);
    var ranges = [];
    tokens.forEach(function (token) {
      var from = 0;
      while (true) {
        var at = normalized.indexOf(token, from);
        if (at === -1) break;
        ranges.push([at, at + token.length]);
        from = at + token.length;
      }
    });
    if (!ranges.length) return ranges;
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    var merged = [ranges[0]];
    for (var i = 1; i < ranges.length; i += 1) {
      var last = merged[merged.length - 1];
      if (ranges[i][0] <= last[1]) last[1] = Math.max(last[1], ranges[i][1]);
      else merged.push(ranges[i]);
    }
    return merged;
  }

  /** Wraps every token match inside one text node with <mark class="search-hit">. */
  function markTextNode(textNode, tokens, marks) {
    var value = textNode.nodeValue;
    var ranges = matchRanges(value, tokens);
    if (!ranges.length) return;

    var fragment = document.createDocumentFragment();
    var cursor = 0;
    ranges.forEach(function (range) {
      if (range[0] > cursor) {
        fragment.appendChild(document.createTextNode(value.slice(cursor, range[0])));
      }
      var mark = document.createElement('mark');
      mark.className = 'search-hit';
      mark.textContent = value.slice(range[0], range[1]);
      fragment.appendChild(mark);
      marks.push(mark);
      cursor = range[1];
    });
    if (cursor < value.length) {
      fragment.appendChild(document.createTextNode(value.slice(cursor)));
    }
    textNode.parentNode.replaceChild(fragment, textNode);
  }

  function applyQueryHighlight(query, anchor) {
    var article = document.querySelector('[data-article]');
    if (!article || !query) return;

    Array.prototype.forEach.call(article.querySelectorAll('mark.search-hit'), function (mark) {
      var parent = mark.parentNode;
      parent.replaceChild(document.createTextNode(mark.textContent), mark);
      parent.normalize();
    });

    var tokens = fold(query).split(/\s+/).filter(function (token) { return token.length > 1; });
    if (!tokens.length) return;

    var scope = article;
    if (anchor) {
      var heading = document.getElementById(anchor);
      if (heading) scope = heading.parentNode;
    }

    var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var parentTag = node.parentNode.nodeName;
        if (parentTag === 'SCRIPT' || parentTag === 'STYLE') return NodeFilter.FILTER_REJECT;
        if (node.parentNode.closest('pre.mermaid')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    // Pass 1: collect the text nodes belonging to the target section. Marking as
    // we walk would detach the walker's current node and stop the traversal.
    var started = !anchor;
    var headingNode = anchor ? document.getElementById(anchor) : null;
    var candidates = [];
    var node;
    while ((node = walker.nextNode())) {
      var ownHeading = node.parentNode.closest('h1,h2,h3,h4,h5,h6');
      if (!started) {
        if (headingNode && headingNode.contains(node)) started = true;
        continue;
      }
      // Stop at the next heading — the section ends there.
      if (headingNode && ownHeading && ownHeading !== headingNode) break;
      if (ownHeading === headingNode && headingNode) continue; // skip the heading itself
      candidates.push(node);
    }

    // Pass 2: replace each matching text node with a marked-up fragment.
    var marks = [];
    for (var i = 0; i < candidates.length && marks.length < 12; i += 1) {
      markTextNode(candidates[i], tokens, marks);
    }

    var focus = marks[0] || headingNode;
    if (focus) {
      focus.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    setTimeout(function () {
      marks.forEach(function (mark) {
        if (!mark.parentNode) return;
        var parent = mark.parentNode;
        parent.replaceChild(document.createTextNode(mark.textContent), mark);
        parent.normalize();
      });
      var url = new URL(location.href);
      url.searchParams.delete('q');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }, 6000);
  }

  var params = new URLSearchParams(location.search);

  // ?search=<query> opens the dialog pre-filled, so a search can be linked to.
  var presetSearch = params.get('search');
  if (presetSearch !== null && dialog) {
    openDialog();
    input.value = presetSearch;
    loadIndex().then(function () { runSearch(presetSearch); });
  }

  var incoming = params.get('q');
  if (incoming) {
    var anchor = location.hash ? decodeURIComponent(location.hash.slice(1)) : null;
    // Let layout settle (and the anchor jump happen) before highlighting.
    setTimeout(function () { applyQueryHighlight(incoming, anchor); }, 120);
  }
})();
