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

  window.addEventListener('keydown', (e) => {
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
