(function () {
  'use strict';

  const SUPPORTED_EXT = ['.md', '.markdown', '.mdown', '.mkd'];
  const THEME_KEY = 'md-viewer-theme';
  const TOC_WIDTH_KEY = 'md-viewer-toc-width';
  const DEFAULT_TOC_WIDTH = 260;
  const MIN_TOC_WIDTH = 180;
  const MAX_TOC_WIDTH = 560;

  const state = {
    tabs: [],
    activeId: null,
    viewMode: 'preview', // 'preview' | 'raw'
    tocOpen: false,
    nextTabId: 1
  };

  const els = {
    fileInput: document.getElementById('fileInput'),
    openFilesBtn: document.getElementById('openFilesBtn'),
    emptyOpenBtn: document.getElementById('emptyOpenBtn'),
    addTabBtn: document.getElementById('addTabBtn'),
    dropZone: document.getElementById('dropZone'),
    dragOverlay: document.getElementById('dragOverlay'),
    tabBar: document.getElementById('tabBar'),
    tabList: document.getElementById('tabList'),
    emptyState: document.getElementById('emptyState'),
    viewerShell: document.getElementById('viewerShell'),
    viewerScroll: document.getElementById('viewerScroll'),
    docMeta: document.getElementById('docMeta'),
    markdownContent: document.getElementById('markdownContent'),
    rawContent: document.getElementById('rawContent'),
    viewModeBtn: document.getElementById('viewModeBtn'),
    viewModeLabel: document.getElementById('viewModeLabel'),
    tocToggleBtn: document.getElementById('tocToggleBtn'),
    tocPanel: document.getElementById('tocPanel'),
    tocResizer: document.getElementById('tocResizer'),
    tocList: document.getElementById('tocList'),
    exportWrap: document.getElementById('exportWrap'),
    exportBtn: document.getElementById('exportBtn'),
    exportMenu: document.getElementById('exportMenu'),
    exportHtmlBtn: document.getElementById('exportHtmlBtn'),
    exportPdfBtn: document.getElementById('exportPdfBtn'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    toastContainer: document.getElementById('toastContainer')
  };

  // ---------- Theme ----------
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') {
      document.documentElement.setAttribute('data-theme', saved);
      return;
    }
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(THEME_KEY, next);
  }

  // ---------- Helpers ----------
  function isMarkdownFile(file) {
    const name = (file.name || '').toLowerCase();
    return SUPPORTED_EXT.some(ext => name.endsWith(ext));
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function countStats(text) {
    const lines = text ? text.split(/\r\n|\r|\n/).length : 0;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const minutes = Math.max(1, Math.ceil(words / 220));
    return { lines, words, minutes };
  }

  function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    els.toastContainer.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 220);
    }, 2800);
  }

  function getActiveTab() {
    return state.tabs.find(tab => tab.id === state.activeId) || null;
  }

  function saveCurrentScroll() {
    const active = getActiveTab();
    if (active) {
      active.scrollTop = els.viewerScroll.scrollTop;
    }
  }

  // ---------- File Handling ----------
  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('파일을 읽지 못했습니다.'));
      reader.readAsText(file, 'UTF-8');
    });
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const valid = [];
    const skipped = [];

    for (const file of files) {
      if (isMarkdownFile(file)) {
        valid.push(file);
      } else {
        skipped.push(file.name);
      }
    }

    if (skipped.length > 0) {
      showToast(`지원하지 않는 파일 제외: ${skipped.join(', ')}`);
    }

    if (valid.length === 0) return;

    saveCurrentScroll();

    let lastOpenedId = null;
    for (const file of valid) {
      try {
        const content = await readFileAsText(file);
        const existing = state.tabs.find(
          tab => tab.name === file.name && tab.size === file.size && tab.lastModified === file.lastModified
        );

        if (existing) {
          lastOpenedId = existing.id;
          continue;
        }

        const rendered = window.MarkdownEngine.render(content);
        const tab = {
          id: state.nextTabId++,
          name: file.name,
          size: file.size,
          lastModified: file.lastModified,
          content,
          html: rendered.html,
          toc: rendered.toc,
          stats: countStats(content),
          scrollTop: 0
        };
        state.tabs.push(tab);
        lastOpenedId = tab.id;
      } catch {
        showToast(`${file.name} 파일을 여는 데 실패했습니다.`);
      }
    }

    if (lastOpenedId !== null) {
      state.activeId = lastOpenedId;
      renderApp();
    }
  }

  function openFilePicker() {
    els.fileInput.value = '';
    els.fileInput.click();
  }

  // ---------- Tab Actions ----------
  function activateTab(id) {
    if (state.activeId === id) return;
    saveCurrentScroll();
    state.activeId = id;
    renderApp();
  }

  function closeTab(id) {
    const index = state.tabs.findIndex(tab => tab.id === id);
    if (index === -1) return;

    state.tabs.splice(index, 1);

    if (state.activeId === id) {
      if (state.tabs.length === 0) {
        state.activeId = null;
      } else {
        const nextIndex = Math.min(index, state.tabs.length - 1);
        state.activeId = state.tabs[nextIndex].id;
      }
    }

    renderApp();
  }

  // ---------- Rendering ----------
  function renderTabs() {
    const hasTabs = state.tabs.length > 0;
    els.tabBar.hidden = !hasTabs;
    els.tabList.innerHTML = '';

    if (!hasTabs) return;

    for (const tab of state.tabs) {
      const isActive = tab.id === state.activeId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tab-item${isActive ? ' active' : ''}`;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(isActive));
      btn.title = tab.name;

      btn.innerHTML =
        `<span class="tab-icon" aria-hidden="true">` +
          `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
            `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />` +
            `<polyline points="14 2 14 8 20 8" />` +
          `</svg>` +
        `</span>` +
        `<span class="tab-label"></span>` +
        `<span class="tab-close" role="button" tabindex="-1" aria-label="${window.MarkdownEngine.escapeHtml(tab.name)} 탭 닫기">` +
          `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
            `<line x1="18" y1="6" x2="6" y2="18" />` +
            `<line x1="6" y1="6" x2="18" y2="18" />` +
          `</svg>` +
        `</span>`;

      btn.querySelector('.tab-label').textContent = tab.name;

      btn.addEventListener('click', (e) => {
        if (e.target.closest('.tab-close')) {
          e.stopPropagation();
          closeTab(tab.id);
          return;
        }
        activateTab(tab.id);
      });

      btn.addEventListener('auxclick', (e) => {
        if (e.button === 1) {
          e.preventDefault();
          closeTab(tab.id);
        }
      });

      els.tabList.appendChild(btn);

      if (isActive) {
        requestAnimationFrame(() => {
          btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
      }
    }
  }

  function renderToc(tab) {
    els.tocList.innerHTML = '';
    if (!tab || tab.toc.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'toc-empty';
      empty.textContent = '제목이 없습니다.';
      els.tocList.appendChild(empty);
      return;
    }

    for (const item of tab.toc) {
      const link = document.createElement('a');
      link.href = `#${item.id}`;
      link.className = `toc-link level-${item.level}`;
      const cleanLabel = item.text.replace(/`([^`]*)`/g, '$1');
      link.textContent = cleanLabel;
      link.title = cleanLabel;
      link.addEventListener('click', (e) => {
        e.preventDefault();
        if (state.viewMode !== 'preview') {
          state.viewMode = 'preview';
          renderViewer();
        }
        const target = els.markdownContent.querySelector(`[id="${CSS.escape(item.id)}"]`);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      els.tocList.appendChild(link);
    }
  }

  function renderViewer() {
    const tab = getActiveTab();
    const hasDoc = Boolean(tab);

    els.emptyState.hidden = hasDoc;
    els.viewerShell.hidden = !hasDoc;
    els.viewModeBtn.hidden = !hasDoc;
    els.tocToggleBtn.hidden = !hasDoc;
    if (els.exportWrap) els.exportWrap.hidden = !hasDoc;
    if (!hasDoc) closeExportMenu();

    if (!hasDoc) {
      document.title = 'Markdown Viewer';
      return;
    }

    document.title = `${tab.name} - Markdown Viewer`;

    els.docMeta.innerHTML =
      `<span class="doc-meta-name">${window.MarkdownEngine.escapeHtml(tab.name)}</span>` +
      `<span class="doc-meta-sep">•</span>` +
      `<span>${formatBytes(tab.size)}</span>` +
      `<span class="doc-meta-sep">•</span>` +
      `<span>${tab.stats.lines.toLocaleString()}줄</span>` +
      `<span class="doc-meta-sep">•</span>` +
      `<span>${tab.stats.words.toLocaleString()}단어</span>` +
      `<span class="doc-meta-sep">•</span>` +
      `<span>약 ${tab.stats.minutes}분 읽기</span>`;

    const isRaw = state.viewMode === 'raw';
    els.markdownContent.hidden = isRaw;
    els.rawContent.hidden = !isRaw;
    els.viewModeLabel.textContent = isRaw ? '미리보기' : '원본';

    els.markdownContent.innerHTML = tab.html;
    els.rawContent.textContent = tab.content;

    els.tocPanel.hidden = !state.tocOpen;
    els.tocToggleBtn.setAttribute('aria-pressed', String(state.tocOpen));
    renderToc(tab);

    requestAnimationFrame(() => {
      els.viewerScroll.scrollTop = tab.scrollTop || 0;
    });
  }

  function renderApp() {
    renderTabs();
    renderViewer();
  }

  // ---------- Code copy delegation ----------
  els.markdownContent.addEventListener('click', async (e) => {
    const copyBtn = e.target.closest('[data-copy-code]');
    if (!copyBtn) return;

    const codeBlock = copyBtn.closest('.code-block');
    const codeEl = codeBlock ? codeBlock.querySelector('pre code') : null;
    if (!codeEl) return;

    try {
      const lineEls = codeEl.querySelectorAll('.code-line');
      const textToCopy = lineEls.length > 0
        ? Array.from(lineEls).map(el => el.textContent).join('\n')
        : (codeEl.textContent || '');
      await navigator.clipboard.writeText(textToCopy);
      copyBtn.textContent = '복사됨';
      copyBtn.classList.add('copied');
      setTimeout(() => {
        copyBtn.textContent = '복사';
        copyBtn.classList.remove('copied');
      }, 1600);
    } catch {
      showToast('클립보드 복사에 실패했습니다.');
    }
  });

  // ---------- Internal anchor links inside rendered markdown ----------
  els.markdownContent.addEventListener('click', (e) => {
    const anchor = e.target.closest('a[href^="#"]');
    if (!anchor) return;
    const id = decodeURIComponent(anchor.getAttribute('href').slice(1));
    if (!id) return;
    const target = els.markdownContent.querySelector(`[id="${CSS.escape(id)}"]`);
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  // ---------- Drag & Drop ----------
  let dragDepth = 0;

  function hasDraggedFiles(e) {
    return e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  }

  window.addEventListener('dragenter', (e) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    if (state.tabs.length > 0) {
      els.dragOverlay.hidden = false;
    } else {
      els.dropZone.classList.add('drag-active');
    }
  });

  window.addEventListener('dragover', (e) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });

  window.addEventListener('dragleave', (e) => {
    if (!hasDraggedFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) {
      els.dragOverlay.hidden = true;
      els.dropZone.classList.remove('drag-active');
    }
  });

  window.addEventListener('drop', (e) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    els.dragOverlay.hidden = true;
    els.dropZone.classList.remove('drag-active');
    handleFiles(e.dataTransfer.files);
  });

  // ---------- Export (HTML / PDF) ----------
  function closeExportMenu() {
    if (!els.exportMenu || !els.exportBtn || !els.exportWrap) return;
    els.exportMenu.hidden = true;
    els.exportWrap.classList.remove('open');
    els.exportBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleExportMenu() {
    if (!els.exportMenu || !els.exportBtn || !els.exportWrap) return;
    const willOpen = els.exportMenu.hidden;
    els.exportMenu.hidden = !willOpen;
    els.exportWrap.classList.toggle('open', willOpen);
    els.exportBtn.setAttribute('aria-expanded', String(willOpen));
  }

  function getExportStyles() {
    // Try collecting the exact live stylesheet rules (works on http/https)
    const collected = [];
    for (const sheet of Array.from(document.styleSheets || [])) {
      try {
        const rules = sheet.cssRules;
        if (!rules) continue;
        for (const rule of Array.from(rules)) {
          collected.push(rule.cssText);
        }
      } catch {
        // file:// CORS restriction — fall through to embedded stylesheet below
      }
    }
    if (collected.length > 0) {
      return collected.join('\n');
    }

    // Complete self-contained fallback for file:// usage
    return `
:root{--bg:#f6f7f9;--surface:#fff;--surface-subtle:#f1f3f6;--border:#dfe3ea;--text:#1c2128;--text-muted:#5b6472;--text-soft:#7b8494;--accent:#2563eb;--quote-border:#cbd5e1;--table-stripe:#f8f9fb;--code-bg:#1f1f1f;--code-header:#181818;--code-border:#2b2b2b;--code-text:#d4d4d4;--code-header-text:#ccc;--code-line-num:#6e7681;--code-line-hover:rgba(255,255,255,.04);--code-btn-bg:rgba(255,255,255,.06);--code-btn-border:rgba(255,255,255,.14);--code-btn-text:#ccc;--code-btn-hover:rgba(255,255,255,.14);--tok-comment:#6a9955;--tok-string:#ce9178;--tok-keyword:#569cd6;--tok-control:#c586c0;--tok-function:#dcdcaa;--tok-property:#9cdcfe;--tok-variable:#9cdcfe;--tok-class:#4ec9b0;--tok-builtin:#4fc1ff;--tok-number:#b5cea8;--tok-constant:#569cd6;--tok-color:#ce9178;--tok-tag:#569cd6;--tok-attr:#9cdcfe;--tok-doctype:#569cd6;--tok-operator:#d4d4d4;--tok-punct:#d4d4d4;--tok-value:#ce9178;--tok-css-prop:#9cdcfe;--tok-css-selector:#d7ba7d;--alert-note:#2563eb;--alert-note-bg:rgba(37,99,235,.08);--alert-tip:#16a34a;--alert-tip-bg:rgba(22,163,74,.08);--alert-important:#7c3aed;--alert-important-bg:rgba(124,58,237,.08);--alert-warning:#d97706;--alert-warning-bg:rgba(217,119,6,.09);--alert-caution:#dc2626;--alert-caution-bg:rgba(220,38,38,.08);--font-sans:"Pretendard",-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Segoe UI",Roboto,sans-serif;--font-mono:"JetBrains Mono","Cascadia Code","Fira Code",Consolas,"Courier New",monospace}
[data-theme="dark"]{--bg:#0f1217;--surface:#161b22;--surface-subtle:#1c222b;--border:#2a323f;--text:#e6edf3;--text-muted:#9aa4b2;--text-soft:#768191;--accent:#58a6ff;--quote-border:#3d4859;--table-stripe:#1a2029}
*{box-sizing:border-box}
body{margin:0;padding:32px 24px 64px;background:var(--surface);color:var(--text);font-family:var(--font-sans);font-size:15.5px;line-height:1.75;-webkit-font-smoothing:antialiased}
.doc-container{max-width:1200px;margin:0 auto}
.doc-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-bottom:24px;padding-bottom:14px;border-bottom:1px solid var(--border);font-size:12.5px;color:var(--text-soft)}
.doc-meta-name{font-weight:600;color:var(--text-muted);font-family:var(--font-mono);font-size:12px}
.doc-meta-sep{opacity:.45}
.markdown-body>*:first-child{margin-top:0}
.markdown-body h1,.markdown-body h2,.markdown-body h3,.markdown-body h4,.markdown-body h5,.markdown-body h6{margin:1.6em 0 .65em;font-weight:700;line-height:1.3;letter-spacing:-.015em}
.markdown-body h1{font-size:1.95em;padding-bottom:.3em;border-bottom:1px solid var(--border)}
.markdown-body h2{font-size:1.5em;padding-bottom:.28em;border-bottom:1px solid var(--border)}
.markdown-body h3{font-size:1.25em}.markdown-body h4{font-size:1.05em}.markdown-body h5{font-size:.95em}.markdown-body h6{font-size:.9em;color:var(--text-muted)}
.markdown-body p{margin:0 0 1em}.markdown-body a{color:var(--accent);text-decoration:none}.markdown-body a:hover{text-decoration:underline}
.markdown-body hr{height:1px;margin:1.8em 0;border:none;background:var(--border)}
.markdown-body ul,.markdown-body ol{margin:0 0 1em;padding-left:1.65em}.markdown-body li{margin:.28em 0}
.markdown-body ul.task-list{list-style:none;padding-left:.2em}.markdown-body li.task-item{display:flex;align-items:flex-start;gap:8px}
.markdown-body li.task-item.checked>span{color:var(--text-soft);text-decoration:line-through}
.markdown-body blockquote{margin:1em 0;padding:.2em 0 .2em 1em;border-left:4px solid var(--quote-border);color:var(--text-muted)}
.md-alert{margin:1.1em 0;padding:12px 16px;border-left:4px solid var(--alert-note);border-radius:0 8px 8px 0;background:var(--alert-note-bg)}
.md-alert-title{font-size:13px;font-weight:700;margin-bottom:4px;color:var(--alert-note)}
.md-alert-tip{border-left-color:var(--alert-tip);background:var(--alert-tip-bg)}.md-alert-tip .md-alert-title{color:var(--alert-tip)}
.md-alert-important{border-left-color:var(--alert-important);background:var(--alert-important-bg)}.md-alert-important .md-alert-title{color:var(--alert-important)}
.md-alert-warning{border-left-color:var(--alert-warning);background:var(--alert-warning-bg)}.md-alert-warning .md-alert-title{color:var(--alert-warning)}
.md-alert-caution{border-left-color:var(--alert-caution);background:var(--alert-caution-bg)}.md-alert-caution .md-alert-title{color:var(--alert-caution)}
.markdown-body code{padding:.18em .42em;border-radius:5px;background:var(--surface-subtle);font-family:var(--font-mono);font-size:.87em}
.code-block{margin:1.25em 0;border:1px solid var(--code-border);border-radius:10px;overflow:hidden;background:var(--code-bg)}
.code-block-header{display:flex;align-items:center;justify-content:space-between;height:36px;padding:0 12px 0 14px;background:var(--code-header);border-bottom:1px solid var(--code-border);font-size:12px;color:var(--code-header-text)}
.code-lang{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;color:var(--code-header-text)}
.code-lang-dot{width:8px;height:8px;border-radius:50%;background:#64748b}
.code-lang-js .code-lang-dot{background:#e3c200}.code-lang-php .code-lang-dot{background:#777bb4}.code-lang-html .code-lang-dot{background:#e34f26}.code-lang-css .code-lang-dot{background:#2965f1}
.code-copy-btn{border:1px solid var(--code-btn-border);border-radius:6px;padding:3px 9px;background:var(--code-btn-bg);color:var(--code-btn-text);font-family:inherit;font-size:11.5px;font-weight:600;cursor:pointer}
.code-copy-btn:hover{background:var(--code-btn-hover)}
.code-block pre{margin:0;padding:14px 0;overflow-x:auto;background:var(--code-bg);color:var(--code-text);font-family:var(--font-mono);font-size:13.5px;line-height:1.65;tab-size:2}
.code-block pre code{display:block;padding:0;background:transparent;color:inherit;font-size:inherit;counter-reset:code-line;min-width:max-content}
.code-block .code-line{display:block;min-height:1.65em;padding:0 18px 0 0;counter-increment:code-line}
.code-block .code-line::before{content:counter(code-line);display:inline-block;width:44px;padding-right:16px;margin-right:2px;text-align:right;color:var(--code-line-num);user-select:none;font-size:12px}
.tok-comment{color:var(--tok-comment)}.tok-string{color:var(--tok-string)}.tok-keyword{color:var(--tok-keyword)}.tok-control{color:var(--tok-control)}.tok-function{color:var(--tok-function)}.tok-property{color:var(--tok-property)}.tok-variable{color:var(--tok-variable)}.tok-class{color:var(--tok-class)}.tok-builtin{color:var(--tok-builtin)}.tok-number{color:var(--tok-number)}.tok-constant{color:var(--tok-constant)}.tok-color{color:var(--tok-color)}.tok-tag{color:var(--tok-tag)}.tok-attr{color:var(--tok-attr)}.tok-doctype{color:var(--tok-doctype)}.tok-operator{color:var(--tok-operator)}.tok-punct{color:var(--tok-punct)}.tok-value{color:var(--tok-value)}
.code-block-css .tok-tag,.code-block-css .tok-class,.code-block-css .tok-variable,.code-block-css .tok-function{color:var(--tok-css-selector)}.code-block-css .tok-property{color:var(--tok-css-prop)}.code-block-css .tok-constant{color:var(--tok-value)}
.code-block-diff .diff-sign{display:inline-block;width:16px;text-align:center;margin-right:6px;font-weight:700}
.code-block-diff .code-line.diff-add{background:rgba(155,185,85,.16);box-shadow:inset 3px 0 0 #487e02}.code-block-diff .code-line.diff-add .diff-sign{color:#89d185}
.code-block-diff .code-line.diff-del{background:rgba(255,0,0,.14);box-shadow:inset 3px 0 0 #f14c4c}.code-block-diff .code-line.diff-del .diff-sign{color:#f48771}
.code-block-diff .code-line.diff-hunk{background:rgba(55,148,255,.12);color:#4fc1ff;font-weight:600;padding-left:8px}.code-block-diff .code-line.diff-meta{color:#858585;padding-left:8px}
.table-wrap{margin:1.1em 0;overflow-x:auto;border:1px solid var(--border);border-radius:9px}
.markdown-body table{width:100%;border-collapse:collapse;font-size:14px}.markdown-body th,.markdown-body td{padding:9px 13px;border-bottom:1px solid var(--border);text-align:left}
.markdown-body th{background:var(--surface-subtle);font-weight:700}.markdown-body tr:last-child td{border-bottom:none}
.markdown-body tbody tr:nth-child(even){background:var(--table-stripe)}.markdown-body td+td,.markdown-body th+th{border-left:1px solid var(--border)}
.markdown-body img{max-width:100%;height:auto;border-radius:8px}
.frontmatter{margin-bottom:20px;border:1px solid var(--border);border-radius:9px;background:var(--surface-subtle);overflow:hidden;font-size:13px}
.frontmatter summary{padding:8px 14px;cursor:pointer;color:var(--text-muted);font-weight:600}.frontmatter pre{margin:0;padding:10px 14px 12px;border-top:1px solid var(--border);font-family:var(--font-mono);font-size:12.5px;color:var(--text-muted);overflow-x:auto}
.toc-panel{position:relative;width:var(--toc-width,260px);min-width:180px;max-width:560px;flex-shrink:0;border-left:1px solid var(--border);background:var(--bg);display:flex;flex-direction:column;overflow:visible}
.toc-resizer{position:absolute;top:0;bottom:0;left:-4px;width:8px;cursor:col-resize;z-index:6;touch-action:none}
.toc-resizer::after{content:"";position:absolute;top:0;bottom:0;left:3px;width:2px;background:transparent;transition:background .14s ease}
.toc-resizer:hover::after,body.resizing-toc .toc-resizer::after{background:var(--accent)}
body.resizing-toc{cursor:col-resize!important;user-select:none!important}
.toc-header{padding:14px 16px 10px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--text-soft);border-bottom:1px solid var(--border)}
.toc-list{flex:1;overflow-y:auto;padding:10px 8px 20px;display:flex;flex-direction:column;gap:2px}
.toc-empty{padding:12px 10px;font-size:13px;color:var(--text-soft)}
.toc-link{display:block;flex-shrink:0;padding:6px 10px;border-radius:6px;color:var(--text-muted);text-decoration:none;font-size:13px;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transition:background .12s ease,color .12s ease}
.toc-link:hover{background:var(--surface-subtle);color:var(--text)}
.toc-link.level-2{padding-left:18px}.toc-link.level-3{padding-left:30px;font-size:12.5px}
.toc-link.level-4{padding-left:42px;font-size:12.5px;color:var(--text-muted)}.toc-link.level-5,.toc-link.level-6{padding-left:52px;font-size:12px;color:var(--text-muted)}
[data-theme="dark"] .toc-panel{background:#141920}[data-theme="dark"] .toc-header{color:#b8c2cf}
[data-theme="dark"] .toc-link{color:#d8e0ea}[data-theme="dark"] .toc-link.level-3{color:#cbd4e1}
[data-theme="dark"] .toc-link.level-4,[data-theme="dark"] .toc-link.level-5,[data-theme="dark"] .toc-link.level-6{color:#b8c2cf}
[data-theme="dark"] .toc-link:hover{background:#232a36;color:#fff}
[hidden]{display:none!important}
@media print{.code-copy-btn,.toc-panel{display:none!important}.code-block{break-inside:auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
  }

  function exportAsHtml() {
    closeExportMenu();
    const tab = getActiveTab();
    if (!tab) return;

    const theme = document.documentElement.getAttribute('data-theme') || 'light';
    const currentTocWidth = getComputedStyle(document.documentElement).getPropertyValue('--toc-width').trim() || `${DEFAULT_TOC_WIDTH}px`;
    const tocHiddenAttr = state.tocOpen ? '' : ' hidden';
    const tocPressed = String(state.tocOpen);
    const baseName = tab.name.replace(/\.(md|markdown|mdown|mkd)$/i, '');
    const safeTitle = window.MarkdownEngine.escapeHtml(baseName);
    const styles = getExportStyles();

    const docHtml = `<!DOCTYPE html>
<html lang="ko" data-theme="${theme}" style="--toc-width: ${currentTocWidth};">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
${styles}
  html, body { height: 100%; margin: 0; overflow: hidden; background: var(--surface); color: var(--text); }
  .export-shell { display: flex; height: 100vh; width: 100%; background: var(--surface); position: relative; }
  .export-scroll { flex: 1; min-width: 0; overflow-y: auto; padding: 28px 32px 64px; scroll-behavior: smooth; }
  .export-actions {
    position: fixed;
    top: 14px;
    right: 18px;
    z-index: 50;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .export-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 34px;
    padding: 0 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
    color: var(--text-muted);
    font-family: var(--font-sans);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    white-space: nowrap;
  }
  .export-btn:hover { background: var(--surface-subtle); color: var(--text); }
  .export-btn[aria-pressed="true"] {
    background: var(--accent-soft, rgba(37, 99, 235, 0.1));
    color: var(--accent);
    border-color: transparent;
  }
  .export-theme-btn { width: 34px; padding: 0; }
  .export-theme-btn .icon-sun { display: none; }
  [data-theme="dark"] .export-theme-btn .icon-sun { display: block; }
  [data-theme="dark"] .export-theme-btn .icon-moon { display: none; }
  .toc-panel { height: 100vh; }
  .toc-header { padding-top: 18px; padding-bottom: 14px; }
  @media (max-width: 900px) {
    .export-scroll { padding: 20px 18px 52px; }
    .toc-panel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 40; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.25); }
  }
  @media print {
    html, body, .export-shell, .export-scroll { height: auto !important; overflow: visible !important; display: block !important; }
    .export-actions, .toc-panel { display: none !important; }
    .export-scroll { padding: 0 !important; }
  }
  </style>
</head>
<body>
  <div class="export-actions">
    <button id="exportTocBtn" class="export-btn" type="button" title="목차 열기/닫기" aria-pressed="${tocPressed}">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <line x1="8" y1="6" x2="21" y2="6" />
        <line x1="8" y1="12" x2="21" y2="12" />
        <line x1="8" y1="18" x2="21" y2="18" />
        <line x1="3" y1="6" x2="3.01" y2="6" />
        <line x1="3" y1="12" x2="3.01" y2="12" />
        <line x1="3" y1="18" x2="3.01" y2="18" />
      </svg>
      <span>목차</span>
    </button>
    <button id="exportThemeBtn" class="export-btn export-theme-btn" type="button" title="테마 전환" aria-label="테마 전환">
      <svg class="icon-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="5" />
        <line x1="12" y1="1" x2="12" y2="3" />
        <line x1="12" y1="21" x2="12" y2="23" />
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
        <line x1="1" y1="12" x2="3" y2="12" />
        <line x1="21" y1="12" x2="23" y2="12" />
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
      </svg>
      <svg class="icon-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    </button>
  </div>
  <div class="export-shell">
    <main id="exportScroll" class="export-scroll">
      <div class="doc-container">
        <div class="doc-meta">${els.docMeta.innerHTML}</div>
        <article class="markdown-body">${tab.html}</article>
      </div>
    </main>
    <aside id="tocPanel" class="toc-panel" aria-label="문서 목차"${tocHiddenAttr}>
      <div id="tocResizer" class="toc-resizer" role="separator" aria-orientation="vertical" aria-label="목차 너비 조절" title="드래그하여 너비 조절 (더블클릭: 기본 크기)"></div>
      <div class="toc-header"><span>목차</span></div>
      <nav id="tocList" class="toc-list">${els.tocList.innerHTML}</nav>
    </aside>
  </div>
  <script>
    (function () {
      var THEME_KEY = 'md-export-theme';
      var TOC_KEY = 'md-export-toc-width';
      var DEFAULT_W = 260, MIN_W = 180, MAX_W = 560;
      var themeBtn = document.getElementById('exportThemeBtn');
      var tocBtn = document.getElementById('exportTocBtn');
      var tocPanel = document.getElementById('tocPanel');
      var tocResizer = document.getElementById('tocResizer');
      var tocList = document.getElementById('tocList');

      try {
        var savedTheme = localStorage.getItem(THEME_KEY);
        if (savedTheme === 'dark' || savedTheme === 'light') {
          document.documentElement.setAttribute('data-theme', savedTheme);
        }
      } catch (e) {}

      themeBtn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
      });

      tocBtn.addEventListener('click', function () {
        var willOpen = tocPanel.hidden;
        tocPanel.hidden = !willOpen;
        tocBtn.setAttribute('aria-pressed', String(willOpen));
      });

      tocList.addEventListener('click', function (e) {
        var a = e.target.closest('a[href^="#"]');
        if (!a) return;
        e.preventDefault();
        var id = decodeURIComponent(a.getAttribute('href').slice(1));
        var target = document.getElementById(id);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });

      function applyW(w) {
        var max = Math.min(MAX_W, Math.floor(window.innerWidth * 0.55));
        var clamped = Math.max(MIN_W, Math.min(max, Math.round(w)));
        document.documentElement.style.setProperty('--toc-width', clamped + 'px');
        return clamped;
      }
      try {
        var savedW = Number(localStorage.getItem(TOC_KEY));
        if (savedW >= MIN_W) applyW(savedW);
      } catch (e) {}

      var dragging = false;
      tocResizer.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        dragging = true;
        document.body.classList.add('resizing-toc');
        tocResizer.setPointerCapture(e.pointerId);
      });
      tocResizer.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        applyW(window.innerWidth - e.clientX);
      });
      function endDrag(e) {
        if (!dragging) return;
        dragging = false;
        document.body.classList.remove('resizing-toc');
        if (e && tocResizer.hasPointerCapture(e.pointerId)) tocResizer.releasePointerCapture(e.pointerId);
        var w = parseInt(getComputedStyle(tocPanel).width, 10);
        try { if (w) localStorage.setItem(TOC_KEY, String(w)); } catch (err) {}
      }
      tocResizer.addEventListener('pointerup', endDrag);
      tocResizer.addEventListener('pointercancel', endDrag);
      tocResizer.addEventListener('dblclick', function () {
        var reset = applyW(DEFAULT_W);
        try { localStorage.setItem(TOC_KEY, String(reset)); } catch (err) {}
      });
    })();
    document.addEventListener('click', async function (e) {
      var btn = e.target.closest('[data-copy-code]');
      if (!btn) return;
      var block = btn.closest('.code-block');
      var codeEl = block ? block.querySelector('pre code') : null;
      if (!codeEl) return;
      var lines = codeEl.querySelectorAll('.code-line');
      var text = lines.length ? Array.from(lines).map(function (el) { return el.textContent; }).join('\\n') : (codeEl.textContent || '');
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = '복사됨';
        setTimeout(function () { btn.textContent = '복사'; }, 1600);
      } catch (err) {}
    });
  </script>
</body>
</html>`;

    const blob = new Blob([docHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(`${baseName}.html 저장 완료`);
  }

  function exportAsPdf() {
    closeExportMenu();
    const tab = getActiveTab();
    if (!tab) return;

    const wasRaw = state.viewMode === 'raw';
    if (wasRaw) {
      state.viewMode = 'preview';
      renderViewer();
    }

    showToast('인쇄 창에서 "배경 그래픽"을 켜면 화면과 동일하게 저장됩니다.');
    requestAnimationFrame(() => {
      window.print();
      if (wasRaw) {
        state.viewMode = 'raw';
        renderViewer();
      }
    });
  }

  // ---------- Events ----------
  els.openFilesBtn.addEventListener('click', openFilePicker);
  els.emptyOpenBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openFilePicker();
  });
  els.addTabBtn.addEventListener('click', openFilePicker);
  els.dropZone.addEventListener('click', openFilePicker);
  els.dropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openFilePicker();
    }
  });

  els.fileInput.addEventListener('change', (e) => {
    handleFiles(e.target.files);
  });

  els.viewModeBtn.addEventListener('click', () => {
    state.viewMode = state.viewMode === 'preview' ? 'raw' : 'preview';
    renderViewer();
  });

  els.tocToggleBtn.addEventListener('click', () => {
    state.tocOpen = !state.tocOpen;
    els.tocPanel.hidden = !state.tocOpen;
    els.tocToggleBtn.setAttribute('aria-pressed', String(state.tocOpen));
  });

  els.themeToggleBtn.addEventListener('click', toggleTheme);

  if (els.exportBtn) {
    els.exportBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleExportMenu();
    });
  }
  if (els.exportHtmlBtn) {
    els.exportHtmlBtn.addEventListener('click', exportAsHtml);
  }
  if (els.exportPdfBtn) {
    els.exportPdfBtn.addEventListener('click', exportAsPdf);
  }

  document.addEventListener('click', (e) => {
    if (els.exportWrap && !els.exportWrap.contains(e.target)) {
      closeExportMenu();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeExportMenu();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      openFilePicker();
    }
  });

  // ---------- TOC Resize ----------
  function clampTocWidth(width) {
    const maxAllowed = Math.min(MAX_TOC_WIDTH, Math.floor(window.innerWidth * 0.55));
    return Math.max(MIN_TOC_WIDTH, Math.min(maxAllowed, Math.round(width)));
  }

  function applyTocWidth(width) {
    const clamped = clampTocWidth(width);
    document.documentElement.style.setProperty('--toc-width', `${clamped}px`);
    return clamped;
  }

  function initTocResize() {
    const saved = Number(localStorage.getItem(TOC_WIDTH_KEY));
    if (Number.isFinite(saved) && saved >= MIN_TOC_WIDTH) {
      applyTocWidth(saved);
    } else {
      applyTocWidth(DEFAULT_TOC_WIDTH);
    }

    if (!els.tocResizer) return;

    let dragging = false;

    els.tocResizer.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      document.body.classList.add('resizing-toc');
      els.tocResizer.setPointerCapture(e.pointerId);
    });

    els.tocResizer.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const newWidth = window.innerWidth - e.clientX;
      applyTocWidth(newWidth);
    });

    function endDrag(e) {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove('resizing-toc');
      if (e && els.tocResizer.hasPointerCapture(e.pointerId)) {
        els.tocResizer.releasePointerCapture(e.pointerId);
      }
      const current = parseInt(getComputedStyle(els.tocPanel).width, 10);
      if (Number.isFinite(current)) {
        localStorage.setItem(TOC_WIDTH_KEY, String(current));
      }
    }

    els.tocResizer.addEventListener('pointerup', endDrag);
    els.tocResizer.addEventListener('pointercancel', endDrag);

    els.tocResizer.addEventListener('dblclick', () => {
      const reset = applyTocWidth(DEFAULT_TOC_WIDTH);
      localStorage.setItem(TOC_WIDTH_KEY, String(reset));
    });
  }

  // ---------- Init ----------
  initTheme();
  initTocResize();
  renderApp();
})();
