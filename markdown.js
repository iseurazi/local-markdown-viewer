(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MarkdownEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeUrl(url, isImage) {
    const trimmed = String(url || '').trim();
    if (!trimmed) return '#';
    if (trimmed.startsWith('#') || trimmed.startsWith('./') || trimmed.startsWith('../') || trimmed.startsWith('/')) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed, 'https://example.invalid');
      const allowed = isImage
        ? ['http:', 'https:', 'data:']
        : ['http:', 'https:', 'mailto:'];
      if (allowed.includes(parsed.protocol)) {
        if (parsed.protocol === 'data:' && !/^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(trimmed)) {
          return '#';
        }
        return trimmed;
      }
      return '#';
    } catch {
      return '#';
    }
  }

  function slugify(text, usedSlugs) {
    let base = String(text || '')
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-') || 'section';

    let slug = base;
    let count = 1;
    while (usedSlugs.has(slug)) {
      slug = `${base}-${count++}`;
    }
    usedSlugs.add(slug);
    return slug;
  }

  function highlightCode(code, lang) {
    const escaped = escapeHtml(code);
    const l = (lang || '').toLowerCase();
    if (!l || l === 'text' || l === 'plain' || l === 'txt') {
      return escaped;
    }

    const tokenRegex = new RegExp(
      [
        '(\\/\\/[^\\n]*)',                                    // line comment //
        '(\\/\\*[\\s\\S]*?\\*\\/)',                            // block comment /* */
        '(#[^\\n]*)',                                          // hash comment (py/sh/yaml)
        '(&quot;(?:\\\\.|[^&]|&(?!quot;))*?&quot;)',           // double-quoted string
        '(&#39;(?:\\\\.|[^&]|&(?!#39;))*?&#39;)',              // single-quoted string
        '(`(?:\\\\.|[^`])*?`)',                                // backtick string
        '\\b(const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|class|extends|new|try|catch|finally|throw|async|await|import|export|from|default|def|elif|pass|with|as|lambda|yield|true|false|null|undefined|None|True|False|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|JOIN|ORDER|BY|GROUP|LIMIT|CREATE|TABLE)\\b',
        '\\b(\\d+(?:\\.\\d+)?)\\b'
      ].join('|'),
      'g'
    );

    const usesHashComment = ['py', 'python', 'sh', 'bash', 'zsh', 'yaml', 'yml', 'toml', 'ruby', 'rb', 'r'].includes(l);

    return escaped.replace(tokenRegex, (match, c1, c2, c3, s1, s2, s3, kw, num) => {
      if (c1 || c2) return `<span class="tok-comment">${match}</span>`;
      if (c3) return usesHashComment ? `<span class="tok-comment">${match}</span>` : match;
      if (s1 || s2 || s3) return `<span class="tok-string">${match}</span>`;
      if (kw) return `<span class="tok-keyword">${match}</span>`;
      if (num) return `<span class="tok-number">${match}</span>`;
      return match;
    });
  }

  function renderInline(raw) {
    const placeholders = [];
    function stash(html) {
      const id = `\u0000${placeholders.length}\u0000`;
      placeholders.push(html);
      return id;
    }

    let text = String(raw || '');

    // Inline code (supports multi-backtick spans)
    text = text.replace(/(`+)([\s\S]*?)\1/g, (_, _ticks, code) => {
      const trimmed = code.startsWith(' ') && code.endsWith(' ') && code.length > 2
        ? code.slice(1, -1)
        : code;
      return stash(`<code>${escapeHtml(trimmed)}</code>`);
    });

    // Images ![alt](url "title")
    text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, alt, url, title) => {
      const safe = escapeHtml(sanitizeUrl(url, true));
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      return stash(`<img src="${safe}" alt="${escapeHtml(alt)}"${titleAttr} loading="lazy" />`);
    });

    // Links [label](url "title")
    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, label, url, title) => {
      const safe = escapeHtml(sanitizeUrl(url, false));
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      const isExternal = /^https?:\/\//i.test(safe);
      const extAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      return stash(`<a href="${safe}"${titleAttr}${extAttrs}>${renderInline(label)}</a>`);
    });

    // Escape remaining HTML safely
    text = escapeHtml(text);

    // Autolinks (bare http/https URLs)
    text = text.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, prefix, url) => {
      return `${prefix}<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
    });

    // Bold + italic
    text = text.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    text = text.replace(/___([^_]+)___/g, '<strong><em>$1</em></strong>');

    // Bold
    text = text.replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/__([\s\S]+?)__/g, '<strong>$1</strong>');

    // Strikethrough
    text = text.replace(/~~([\s\S]+?)~~/g, '<del>$1</del>');

    // Italic
    text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    text = text.replace(/(^|[^_\w])_([^_\n]+)_(?![_\w])/g, '$1<em>$2</em>');

    // Restore placeholders
    text = text.replace(/\u0000(\d+)\u0000/g, (_, idx) => placeholders[Number(idx)]);

    return text;
  }

  function extractFrontmatter(source) {
    const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    if (!match) {
      return { frontmatter: null, body: source };
    }
    return {
      frontmatter: match[1],
      body: source.slice(match[0].length)
    };
  }

  function isTableSeparator(line) {
    const trimmed = line.trim();
    if (!trimmed.includes('|') && !trimmed.includes('-')) return false;
    return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(trimmed) ||
           /^\|?\s*:?-{3,}:?\s*\|$/.test(trimmed);
  }

  function splitTableRow(line) {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split('|').map(cell => cell.trim());
  }

  function parseTableAlignments(line) {
    return splitTableRow(line).map(cell => {
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      if (left && right) return 'center';
      if (right) return 'right';
      return 'left';
    });
  }

  function isHorizontalRule(line) {
    return /^\s{0,3}(?:([-*_])(?:\s*\1){2,})\s*$/.test(line);
  }

  function isHeading(line) {
    return /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
  }

  function isFenceStart(line) {
    return /^\s{0,3}(`{3,}|~{3,})\s*([^`~\s]*)\s*$/.exec(line);
  }

  function isListLine(line) {
    return /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
  }

  function isBlockStart(lines, i) {
    const line = lines[i];
    if (!line.trim()) return true;
    if (isFenceStart(line)) return true;
    if (isHeading(line)) return true;
    if (isHorizontalRule(line)) return true;
    if (/^\s{0,3}>/.test(line)) return true;
    if (isListLine(line)) return true;
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) return true;
    return false;
  }

  const ALERT_LABELS = {
    NOTE: 'Note',
    TIP: 'Tip',
    IMPORTANT: 'Important',
    WARNING: 'Warning',
    CAUTION: 'Caution'
  };

  function parseList(lines, startIndex, parseBlocksFn) {
    const first = isListLine(lines[startIndex]);
    const baseIndent = first[1].replace(/\t/g, '  ').length;
    const isOrdered = /\d/.test(first[2]);
    const tag = isOrdered ? 'ol' : 'ul';
    const items = [];
    let i = startIndex;
    let hasTaskItem = false;

    while (i < lines.length) {
      const match = isListLine(lines[i]);
      if (!match) break;

      const indent = match[1].replace(/\t/g, '  ').length;
      if (indent < baseIndent) break;

      const currentOrdered = /\d/.test(match[2]);
      if (indent === baseIndent && currentOrdered !== isOrdered) break;

      if (indent === baseIndent) {
        const itemLines = [match[3]];
        i++;

        while (i < lines.length) {
          const next = lines[i];
          if (!next.trim()) {
            const lookAhead = i + 1 < lines.length ? isListLine(lines[i + 1]) : null;
            if (lookAhead && lookAhead[1].replace(/\t/g, '  ').length >= baseIndent) {
              i++;
              continue;
            }
            break;
          }
          const nextList = isListLine(next);
          if (nextList) {
            const nextIndent = nextList[1].replace(/\t/g, '  ').length;
            if (nextIndent <= baseIndent) break;
            itemLines.push(next.slice(Math.min(baseIndent + 2, next.length)));
            i++;
            continue;
          }
          const leadingSpaces = next.match(/^\s*/)[0].replace(/\t/g, '  ').length;
          if (leadingSpaces > baseIndent) {
            itemLines.push(next.slice(Math.min(baseIndent + 2, next.length)));
            i++;
            continue;
          }
          break;
        }

        const firstContent = itemLines[0];
        const taskMatch = /^\[([ xX])\]\s+(.*)$/.exec(firstContent);
        const restLines = itemLines.slice(1);
        const nestedHtml = restLines.length > 0 ? parseBlocksFn(restLines) : '';

        if (taskMatch) {
          hasTaskItem = true;
          const checked = taskMatch[1].toLowerCase() === 'x';
          items.push(
            `<li class="task-item${checked ? ' checked' : ''}">` +
            `<input type="checkbox" disabled${checked ? ' checked' : ''} />` +
            `<span>${renderInline(taskMatch[2])}${nestedHtml}</span>` +
            `</li>`
          );
        } else {
          items.push(`<li>${renderInline(firstContent)}${nestedHtml}</li>`);
        }
      } else {
        break;
      }
    }

    const cls = hasTaskItem && !isOrdered ? ' class="task-list"' : '';
    return {
      html: `<${tag}${cls}>${items.join('')}</${tag}>`,
      nextIndex: i
    };
  }

  function render(source) {
    const normalized = String(source || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const { frontmatter, body } = extractFrontmatter(normalized);
    const toc = [];
    const usedSlugs = new Set();

    function parseBlocks(lines) {
      const out = [];
      let i = 0;

      while (i < lines.length) {
        const line = lines[i];

        // Blank lines
        if (!line.trim()) {
          i++;
          continue;
        }

        // Fenced code blocks
        const fence = isFenceStart(line);
        if (fence) {
          const marker = fence[1];
          const lang = fence[2] || '';
          const closeRe = new RegExp(`^\\s{0,3}${marker[0]}{${marker.length},}\\s*$`);
          const codeLines = [];
          i++;
          while (i < lines.length && !closeRe.test(lines[i])) {
            codeLines.push(lines[i]);
            i++;
          }
          if (i < lines.length) i++;
          const codeText = codeLines.join('\n');
          const langLabel = lang ? escapeHtml(lang) : 'text';
          const highlighted = highlightCode(codeText, lang);
          out.push(
            `<div class="code-block">` +
              `<div class="code-block-header">` +
                `<span class="code-lang">${langLabel}</span>` +
                `<button class="code-copy-btn" type="button" data-copy-code>복사</button>` +
              `</div>` +
              `<pre><code>${highlighted}</code></pre>` +
            `</div>`
          );
          continue;
        }

        // Headings
        const heading = isHeading(line);
        if (heading) {
          const level = heading[1].length;
          const text = heading[2].trim();
          const slug = slugify(text, usedSlugs);
          toc.push({ level, text, id: slug });
          out.push(`<h${level} id="${escapeHtml(slug)}">${renderInline(text)}</h${level}>`);
          i++;
          continue;
        }

        // Horizontal rule
        if (isHorizontalRule(line)) {
          out.push('<hr />');
          i++;
          continue;
        }

        // Table
        if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
          const headers = splitTableRow(line);
          const aligns = parseTableAlignments(lines[i + 1]);
          i += 2;
          const rows = [];
          while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
            rows.push(splitTableRow(lines[i]));
            i++;
          }
          const thead = headers
            .map((cell, idx) => `<th style="text-align:${aligns[idx] || 'left'}">${renderInline(cell)}</th>`)
            .join('');
          const tbody = rows
            .map(row => {
              const cells = headers
                .map((_, idx) => `<td style="text-align:${aligns[idx] || 'left'}">${renderInline(row[idx] || '')}</td>`)
                .join('');
              return `<tr>${cells}</tr>`;
            })
            .join('');
          out.push(
            `<div class="table-wrap"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`
          );
          continue;
        }

        // Blockquote / GitHub Alert
        if (/^\s{0,3}>/.test(line)) {
          const quoteLines = [];
          while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
            quoteLines.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
            i++;
          }
          const alertMatch = quoteLines.length > 0
            ? /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i.exec(quoteLines[0].trim())
            : null;
          if (alertMatch) {
            const type = alertMatch[1].toUpperCase();
            const label = ALERT_LABELS[type] || type;
            const inner = parseBlocks(quoteLines.slice(1));
            out.push(
              `<div class="md-alert md-alert-${type.toLowerCase()}">` +
                `<div class="md-alert-title">${label}</div>` +
                `${inner}` +
              `</div>`
            );
          } else {
            out.push(`<blockquote>${parseBlocks(quoteLines)}</blockquote>`);
          }
          continue;
        }

        // Lists
        if (isListLine(line)) {
          const result = parseList(lines, i, parseBlocks);
          out.push(result.html);
          i = result.nextIndex;
          continue;
        }

        // Paragraph
        const paraLines = [];
        while (i < lines.length && !isBlockStart(lines, i)) {
          paraLines.push(lines[i]);
          i++;
        }
        if (paraLines.length > 0) {
          const html = paraLines.map(l => {
            if (/ {2,}$/.test(l)) {
              return renderInline(l.trimEnd()) + '<br />';
            }
            return renderInline(l);
          }).join('\n');
          out.push(`<p>${html}</p>`);
        }
      }

      return out.join('\n');
    }

    let html = parseBlocks(body.split('\n'));
    if (frontmatter !== null) {
      html =
        `<details class="frontmatter">` +
          `<summary>Frontmatter</summary>` +
          `<pre>${escapeHtml(frontmatter)}</pre>` +
        `</details>\n` + html;
    }

    return { html, toc };
  }

  return { render, escapeHtml };
});
