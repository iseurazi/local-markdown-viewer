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

  const LANG_META = {
    js: { label: 'JavaScript', key: 'js' },
    javascript: { label: 'JavaScript', key: 'js' },
    mjs: { label: 'JavaScript', key: 'js' },
    cjs: { label: 'JavaScript', key: 'js' },
    jsx: { label: 'JSX', key: 'js' },
    ts: { label: 'TypeScript', key: 'js' },
    typescript: { label: 'TypeScript', key: 'js' },
    tsx: { label: 'TSX', key: 'js' },
    php: { label: 'PHP', key: 'php' },
    phtml: { label: 'PHP', key: 'php' },
    html: { label: 'HTML', key: 'html' },
    htm: { label: 'HTML', key: 'html' },
    xml: { label: 'XML', key: 'html' },
    svg: { label: 'SVG', key: 'html' },
    css: { label: 'CSS', key: 'css' },
    scss: { label: 'SCSS', key: 'css' },
    sass: { label: 'SASS', key: 'css' },
    less: { label: 'LESS', key: 'css' },
    diff: { label: 'Diff', key: 'diff' },
    patch: { label: 'Diff', key: 'diff' }
  };

  function inferLangFromHeading(headingText) {
    const text = String(headingText || '').toLowerCase();
    const match = text.match(/\.([a-z0-9]+)(?=[`'"\s)\]}]|$)/);
    if (!match) return null;
    const ext = match[1];
    if (ext === 'php' || ext === 'phtml') return 'php';
    if (ext === 'js' || ext === 'mjs' || ext === 'cjs' || ext === 'jsx' || ext === 'ts' || ext === 'tsx') return 'js';
    if (ext === 'css' || ext === 'scss' || ext === 'sass' || ext === 'less') return 'css';
    if (ext === 'html' || ext === 'htm' || ext === 'xml' || ext === 'svg') return 'html';
    return null;
  }

  function tok(cls, text) {
    if (!text) return '';
    return `<span class="tok-${cls}">${escapeHtml(text)}</span>`;
  }

  function isIdentStart(ch) {
    return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$';
  }

  function isIdentChar(ch) {
    return isIdentStart(ch) || (ch >= '0' && ch <= '9');
  }

  function isDigit(ch) {
    return ch >= '0' && ch <= '9';
  }

  function skipWs(src, i) {
    while (i < src.length && (src[i] === ' ' || src[i] === '\t' || src[i] === '\n')) i++;
    return i;
  }

  function readQuoted(src, start, quote, allowBackslash) {
    let i = start + 1;
    while (i < src.length) {
      const ch = src[i];
      if (allowBackslash && ch === '\\' && i + 1 < src.length) {
        i += 2;
        continue;
      }
      if (ch === quote) return i + 1;
      i++;
    }
    return src.length;
  }

  // ---------- JavaScript / TypeScript ----------
  const JS_CONTROL = new Set([
    'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break',
    'continue', 'return', 'try', 'catch', 'finally', 'throw', 'await', 'yield',
    'import', 'export', 'from', 'as'
  ]);
  const JS_KEYWORDS = new Set([
    'const', 'let', 'var', 'function', 'class', 'extends', 'new', 'async',
    'typeof', 'instanceof', 'in', 'of', 'delete', 'void', 'static', 'get', 'set',
    'interface', 'type', 'enum', 'implements', 'public', 'private', 'protected',
    'readonly', 'abstract', 'declare'
  ]);
  const JS_CONSTANTS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);
  const JS_BUILTINS = new Set([
    'this', 'super', 'window', 'document', 'console', 'Math', 'JSON', 'Object',
    'Array', 'String', 'Number', 'Boolean', 'Date', 'Promise', 'Map', 'Set',
    'RegExp', 'Error', 'Symbol', 'BigInt', 'URL', 'fetch', 'localStorage',
    'sessionStorage', 'navigator', 'module', 'exports', 'process'
  ]);

  function tokenizeJS(code) {
    const out = [];
    let i = 0;
    const len = code.length;
    let prevNonWs = '';

    while (i < len) {
      const ch = code[i];
      const next = code[i + 1];

      // Line comment
      if (ch === '/' && next === '/') {
        let end = code.indexOf('\n', i + 2);
        if (end === -1) end = len;
        out.push(tok('comment', code.slice(i, end)));
        i = end;
        continue;
      }

      // Block comment
      if (ch === '/' && next === '*') {
        let end = code.indexOf('*/', i + 2);
        end = end === -1 ? len : end + 2;
        out.push(tok('comment', code.slice(i, end)));
        i = end;
        continue;
      }

      // Strings & template literals
      if (ch === '"' || ch === "'") {
        const end = readQuoted(code, i, ch, true);
        out.push(tok('string', code.slice(i, end)));
        i = end;
        prevNonWs = 'STR';
        continue;
      }

      if (ch === '`') {
        const end = readQuoted(code, i, '`', true);
        const tpl = code.slice(i, end);
        // Highlight ${ ... } inside template strings cleanly
        let pos = 0;
        while (pos < tpl.length) {
          const exprStart = tpl.indexOf('${', pos);
          if (exprStart === -1) {
            out.push(tok('string', tpl.slice(pos)));
            break;
          }
          if (exprStart > pos) out.push(tok('string', tpl.slice(pos, exprStart)));
          let depth = 1;
          let cur = exprStart + 2;
          while (cur < tpl.length && depth > 0) {
            if (tpl[cur] === '{') depth++;
            else if (tpl[cur] === '}') depth--;
            cur++;
          }
          if (depth === 0) {
            out.push(tok('punct', '${'));
            out.push(tokenizeJS(tpl.slice(exprStart + 2, cur - 1)));
            out.push(tok('punct', '}'));
            pos = cur;
          } else {
            out.push(tok('string', tpl.slice(exprStart)));
            break;
          }
        }
        i = end;
        prevNonWs = 'STR';
        continue;
      }

      // Numbers
      if (isDigit(ch) || (ch === '.' && isDigit(next))) {
        let end = i;
        if (ch === '0' && (next === 'x' || next === 'X' || next === 'b' || next === 'B' || next === 'o' || next === 'O')) {
          end += 2;
          while (end < len && /[0-9a-fA-F_]/.test(code[end])) end++;
        } else {
          while (end < len && /[0-9_.]/.test(code[end])) end++;
          if (end < len && (code[end] === 'e' || code[end] === 'E')) {
            end++;
            if (end < len && (code[end] === '+' || code[end] === '-')) end++;
            while (end < len && /[0-9_]/.test(code[end])) end++;
          }
          if (end < len && code[end] === 'n') end++;
        }
        out.push(tok('number', code.slice(i, end)));
        i = end;
        prevNonWs = 'NUM';
        continue;
      }

      // Identifiers
      if (isIdentStart(ch)) {
        let end = i + 1;
        while (end < len && isIdentChar(code[end])) end++;
        const word = code.slice(i, end);
        const after = skipWs(code, end);
        const nextChar = code[after];

        const isMember = prevNonWs === '.' || prevNonWs === '?.';
        const isObjKey = !isMember && nextChar === ':' && (prevNonWs === '{' || prevNonWs === ',' || prevNonWs === '');

        if (isMember) {
          out.push(tok(nextChar === '(' ? 'function' : 'property', word));
        } else if (JS_CONTROL.has(word)) {
          out.push(tok('control', word));
        } else if (JS_KEYWORDS.has(word)) {
          out.push(tok('keyword', word));
        } else if (JS_CONSTANTS.has(word)) {
          out.push(tok('constant', word));
        } else if (JS_BUILTINS.has(word)) {
          out.push(tok('builtin', word));
        } else if (prevNonWs === 'new' || prevNonWs === 'class' || prevNonWs === 'extends') {
          out.push(tok('class', word));
        } else if (nextChar === '(') {
          out.push(tok('function', word));
        } else if (isObjKey) {
          out.push(tok('property', word));
        } else if (/^[A-Z][a-zA-Z0-9_]*$/.test(word)) {
          out.push(tok('class', word));
        } else {
          out.push(tok('variable', word));
        }

        i = end;
        prevNonWs = word;
        continue;
      }

      // Multi-char operators
      if (ch === '?' && next === '.') {
        out.push(tok('operator', '?.'));
        i += 2;
        prevNonWs = '?.';
        continue;
      }
      if (ch === '=' && next === '>') {
        out.push(tok('keyword', '=>'));
        i += 2;
        prevNonWs = '=>';
        continue;
      }
      if ('=+-*/%<>!&|^~?:'.includes(ch)) {
        let end = i + 1;
        while (end < len && '=+-*/%<>!&|^~?'.includes(code[end]) && end - i < 3) end++;
        const op = code.slice(i, end);
        out.push(tok('operator', op));
        i = end;
        prevNonWs = op;
        continue;
      }

      if ('()[]{},;.'.includes(ch)) {
        out.push(tok('punct', ch));
        i++;
        prevNonWs = ch;
        continue;
      }

      out.push(escapeHtml(ch));
      i++;
    }

    return out.join('');
  }

  // ---------- PHP ----------
  const PHP_CONTROL = new Set([
    'if', 'else', 'elseif', 'endif', 'switch', 'case', 'default', 'endswitch',
    'match', 'for', 'endfor', 'foreach', 'endforeach', 'as', 'while', 'endwhile',
    'do', 'break', 'continue', 'return', 'try', 'catch', 'finally', 'throw',
    'yield', 'include', 'include_once', 'require', 'require_once', 'use', 'namespace'
  ]);
  const PHP_KEYWORDS = new Set([
    'function', 'fn', 'class', 'interface', 'trait', 'enum', 'extends', 'implements',
    'new', 'clone', 'instanceof', 'public', 'private', 'protected', 'static',
    'abstract', 'final', 'readonly', 'const', 'var', 'global', 'echo', 'print',
    'array', 'callable', 'iterable', 'object', 'string', 'int', 'float', 'bool',
    'void', 'mixed', 'never', 'isset', 'empty', 'unset', 'die', 'exit', 'list',
    'and', 'or', 'xor'
  ]);
  const PHP_CONSTANTS = new Set([
    'true', 'false', 'null', 'TRUE', 'FALSE', 'NULL',
    '__DIR__', '__FILE__', '__LINE__', '__CLASS__', '__FUNCTION__', '__METHOD__', '__NAMESPACE__'
  ]);

  function tokenizePHPSegment(code) {
    const out = [];
    let i = 0;
    const len = code.length;
    let prevOp = '';

    while (i < len) {
      const ch = code[i];
      const next = code[i + 1];

      // Comments //, #, /* */
      if ((ch === '/' && next === '/') || (ch === '#' && next !== '[')) {
        let end = code.indexOf('\n', i + 1);
        if (end === -1) end = len;
        out.push(tok('comment', code.slice(i, end)));
        i = end;
        continue;
      }
      if (ch === '/' && next === '*') {
        let end = code.indexOf('*/', i + 2);
        end = end === -1 ? len : end + 2;
        out.push(tok('comment', code.slice(i, end)));
        i = end;
        continue;
      }

      // Strings
      if (ch === '"' || ch === "'") {
        const end = readQuoted(code, i, ch, true);
        out.push(tok('string', code.slice(i, end)));
        i = end;
        prevOp = 'STR';
        continue;
      }

      // Variables $foo, $this
      if (ch === '$' && i + 1 < len && (/[a-zA-Z_]/.test(next))) {
        let end = i + 2;
        while (end < len && /[a-zA-Z0-9_]/.test(code[end])) end++;
        const v = code.slice(i, end);
        out.push(tok(v === '$this' ? 'builtin' : 'variable', v));
        i = end;
        prevOp = 'VAR';
        continue;
      }

      // Numbers
      if (isDigit(ch)) {
        let end = i;
        while (end < len && /[0-9_.]/.test(code[end])) end++;
        out.push(tok('number', code.slice(i, end)));
        i = end;
        prevOp = 'NUM';
        continue;
      }

      // Identifiers
      if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
        let end = i + 1;
        while (end < len && /[a-zA-Z0-9_]/.test(code[end])) end++;
        const word = code.slice(i, end);
        const after = skipWs(code, end);
        const nextChar = code[after];
        const lower = word.toLowerCase();

        if (prevOp === '->' || prevOp === '?->') {
          out.push(tok(nextChar === '(' ? 'function' : 'property', word));
        } else if (prevOp === '::') {
          out.push(tok(nextChar === '(' ? 'function' : 'constant', word));
        } else if (PHP_CONTROL.has(lower)) {
          out.push(tok('control', word));
        } else if (PHP_KEYWORDS.has(lower)) {
          out.push(tok('keyword', word));
        } else if (PHP_CONSTANTS.has(word) || PHP_CONSTANTS.has(lower)) {
          out.push(tok('constant', word));
        } else if (prevOp === 'new' || prevOp === 'class' || prevOp === 'extends' || prevOp === 'implements') {
          out.push(tok('class', word));
        } else if (nextChar === '(') {
          out.push(tok('function', word));
        } else if (word === 'self' || word === 'parent' || /^[A-Z][a-zA-Z0-9_]*$/.test(word)) {
          out.push(tok('class', word));
        } else {
          out.push(tok('constant', word));
        }

        i = end;
        prevOp = word;
        continue;
      }

      // PHP object / scope operators
      if (ch === '?' && next === '-' && code[i + 2] === '>') {
        out.push(tok('operator', '?->'));
        i += 3;
        prevOp = '?->';
        continue;
      }
      if (ch === '-' && next === '>') {
        out.push(tok('operator', '->'));
        i += 2;
        prevOp = '->';
        continue;
      }
      if (ch === ':' && next === ':') {
        out.push(tok('operator', '::'));
        i += 2;
        prevOp = '::';
        continue;
      }
      if (ch === '=' && next === '>') {
        out.push(tok('operator', '=>'));
        i += 2;
        prevOp = '=>';
        continue;
      }
      if ('=+-*/%<>!&|^~?.\\'.includes(ch)) {
        out.push(tok('operator', ch));
        i++;
        prevOp = ch;
        continue;
      }
      if ('()[]{},;:'.includes(ch)) {
        out.push(tok('punct', ch));
        i++;
        prevOp = ch;
        continue;
      }

      out.push(escapeHtml(ch));
      i++;
    }

    return out.join('');
  }

  function tokenizePHP(code) {
    // If snippet has PHP open tags, highlight mixed HTML + PHP properly
    if (!/<\?(?:php|=|\s|$)/i.test(code)) {
      return tokenizePHPSegment(code);
    }

    const out = [];
    let i = 0;
    const len = code.length;

    while (i < len) {
      const openMatch = code.slice(i).match(/<\?(?:php|=)?/i);
      if (!openMatch) {
        out.push(tokenizeHTML(code.slice(i)));
        break;
      }
      const openIdx = i + openMatch.index;
      if (openIdx > i) {
        out.push(tokenizeHTML(code.slice(i, openIdx)));
      }
      const openTag = openMatch[0];
      out.push(tok('tag', openTag));
      const bodyStart = openIdx + openTag.length;
      const closeIdx = code.indexOf('?>', bodyStart);
      if (closeIdx === -1) {
        out.push(tokenizePHPSegment(code.slice(bodyStart)));
        break;
      }
      out.push(tokenizePHPSegment(code.slice(bodyStart, closeIdx)));
      out.push(tok('tag', '?>'));
      i = closeIdx + 2;
    }

    return out.join('');
  }

  // ---------- CSS / SCSS ----------
  const CSS_VALUE_KEYWORDS = new Set([
    'none', 'auto', 'inherit', 'initial', 'unset', 'block', 'inline', 'inline-block',
    'flex', 'inline-flex', 'grid', 'inline-grid', 'absolute', 'relative', 'fixed',
    'sticky', 'static', 'hidden', 'visible', 'scroll', 'solid', 'dashed', 'dotted',
    'center', 'left', 'right', 'top', 'bottom', 'start', 'end', 'stretch', 'wrap',
    'nowrap', 'column', 'row', 'bold', 'normal', 'italic', 'pointer', 'default',
    'transparent', 'currentColor', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear',
    'sans-serif', 'serif', 'monospace', 'border-box', 'content-box', 'space-between',
    'space-around', 'space-evenly', 'cover', 'contain', 'no-repeat'
  ]);

  function tokenizeCSS(code) {
    const out = [];
    let i = 0;
    const len = code.length;
    let braceDepth = 0;
    let inValue = false;

    while (i < len) {
      const ch = code[i];
      const next = code[i + 1];

      // Block comment
      if (ch === '/' && next === '*') {
        let end = code.indexOf('*/', i + 2);
        end = end === -1 ? len : end + 2;
        out.push(tok('comment', code.slice(i, end)));
        i = end;
        continue;
      }

      // Strings
      if (ch === '"' || ch === "'") {
        const end = readQuoted(code, i, ch, true);
        out.push(tok('string', code.slice(i, end)));
        i = end;
        continue;
      }

      // Braces
      if (ch === '{') {
        braceDepth++;
        inValue = false;
        out.push(tok('punct', '{'));
        i++;
        continue;
      }
      if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        inValue = false;
        out.push(tok('punct', '}'));
        i++;
        continue;
      }
      if (ch === ';') {
        inValue = false;
        out.push(tok('punct', ';'));
        i++;
        continue;
      }

      // @rules (@media, @import, @keyframes)
      if (ch === '@') {
        let end = i + 1;
        while (end < len && /[a-zA-Z0-9_-]/.test(code[end])) end++;
        out.push(tok('control', code.slice(i, end)));
        i = end;
        continue;
      }

      // Inside declaration block { ... }
      if (braceDepth > 0) {
        if (!inValue) {
          // CSS property name or custom property (--foo)
          if (ch === '-' || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
            let end = i;
            while (end < len && /[a-zA-Z0-9_-]/.test(code[end])) end++;
            const name = code.slice(i, end);
            const after = skipWs(code, end);
            if (code[after] === ':') {
              out.push(tok(name.startsWith('--') ? 'variable' : 'property', name));
              i = end;
              continue;
            }
            // Nested selector inside @media
            out.push(tok('tag', name));
            i = end;
            continue;
          }
          if (ch === ':') {
            inValue = true;
            out.push(tok('punct', ':'));
            i++;
            continue;
          }
        } else {
          // Declaration value
          if (ch === '!' && code.slice(i, i + 10).toLowerCase() === '!important') {
            out.push(tok('keyword', code.slice(i, i + 10)));
            i += 10;
            continue;
          }
          // Hex color
          if (ch === '#' && /[0-9a-fA-F]/.test(next || '')) {
            let end = i + 1;
            while (end < len && /[0-9a-fA-F]/.test(code[end])) end++;
            out.push(tok('color', code.slice(i, end)));
            i = end;
            continue;
          }
          // Number + unit
          if (isDigit(ch) || (ch === '-' && isDigit(next)) || (ch === '.' && isDigit(next))) {
            let end = i + (ch === '-' ? 1 : 0);
            while (end < len && /[0-9.]/.test(code[end])) end++;
            while (end < len && /[a-zA-Z%]/.test(code[end])) end++;
            out.push(tok('number', code.slice(i, end)));
            i = end;
            continue;
          }
          // CSS function or keyword or custom prop
          if (/[a-zA-Z_-]/.test(ch)) {
            let end = i;
            while (end < len && /[a-zA-Z0-9_-]/.test(code[end])) end++;
            const word = code.slice(i, end);
            if (code[end] === '(') {
              out.push(tok('function', word));
            } else if (word.startsWith('--')) {
              out.push(tok('variable', word));
            } else if (CSS_VALUE_KEYWORDS.has(word)) {
              out.push(tok('constant', word));
            } else {
              out.push(tok('value', word));
            }
            i = end;
            continue;
          }
        }
      }

      // Selector context
      if (ch === '.' && /[a-zA-Z_-]/.test(next || '')) {
        let end = i + 1;
        while (end < len && /[a-zA-Z0-9_-]/.test(code[end])) end++;
        out.push(tok('class', code.slice(i, end)));
        i = end;
        continue;
      }
      if (ch === '#' && /[a-zA-Z_-]/.test(next || '')) {
        let end = i + 1;
        while (end < len && /[a-zA-Z0-9_-]/.test(code[end])) end++;
        out.push(tok('variable', code.slice(i, end)));
        i = end;
        continue;
      }
      if (ch === ':') {
        let end = i + 1;
        if (code[end] === ':') end++;
        if (/[a-zA-Z-]/.test(code[end] || '')) {
          while (end < len && /[a-zA-Z0-9_-]/.test(code[end])) end++;
          out.push(tok('function', code.slice(i, end)));
          i = end;
          continue;
        }
        out.push(tok('punct', ':'));
        i++;
        continue;
      }
      if (/[a-zA-Z_-]/.test(ch)) {
        let end = i;
        while (end < len && /[a-zA-Z0-9_-]/.test(code[end])) end++;
        out.push(tok('tag', code.slice(i, end)));
        i = end;
        continue;
      }
      if ('()[],>+~*='.includes(ch)) {
        out.push(tok('punct', ch));
        i++;
        continue;
      }

      out.push(escapeHtml(ch));
      i++;
    }

    return out.join('');
  }

  // ---------- HTML / XML ----------
  function tokenizeHTMLTagAttrs(attrText) {
    const out = [];
    let i = 0;
    const len = attrText.length;

    while (i < len) {
      const ch = attrText[i];
      if (/\s/.test(ch)) {
        out.push(attrText[i]);
        i++;
        continue;
      }
      if (ch === '=') {
        out.push(tok('punct', '='));
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const end = readQuoted(attrText, i, ch, false);
        out.push(tok('string', attrText.slice(i, end)));
        i = end;
        continue;
      }
      if (/[^\s=/>"'`]/.test(ch)) {
        let end = i;
        while (end < len && /[^\s=/>"'`]/.test(attrText[end])) end++;
        out.push(tok('attr', attrText.slice(i, end)));
        i = end;
        continue;
      }
      out.push(escapeHtml(ch));
      i++;
    }
    return out.join('');
  }

  function tokenizeHTML(code) {
    const out = [];
    let i = 0;
    const len = code.length;

    while (i < len) {
      // Embedded PHP inside HTML
      if (code[i] === '<' && code[i + 1] === '?') {
        const openMatch = code.slice(i).match(/^<\?(?:php|=)?/i);
        const openTag = openMatch ? openMatch[0] : '<?';
        out.push(tok('tag', openTag));
        const bodyStart = i + openTag.length;
        const closeIdx = code.indexOf('?>', bodyStart);
        if (closeIdx === -1) {
          out.push(tokenizePHPSegment(code.slice(bodyStart)));
          break;
        }
        out.push(tokenizePHPSegment(code.slice(bodyStart, closeIdx)));
        out.push(tok('tag', '?>'));
        i = closeIdx + 2;
        continue;
      }

      // HTML Comment
      if (code.startsWith('<!--', i)) {
        let end = code.indexOf('-->', i + 4);
        end = end === -1 ? len : end + 3;
        out.push(tok('comment', code.slice(i, end)));
        i = end;
        continue;
      }

      // Doctype
      if (/^<!DOCTYPE\b/i.test(code.slice(i))) {
        let end = code.indexOf('>', i);
        end = end === -1 ? len : end + 1;
        out.push(tok('doctype', code.slice(i, end)));
        i = end;
        continue;
      }

      // Tags
      if (code[i] === '<' && (/[a-zA-Z/]/.test(code[i + 1] || ''))) {
        const match = code.slice(i).match(/^<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)([\s\S]*?)(\/?)>/);
        if (match) {
          const [full, slash, tagName, attrs, selfClose] = match;
          out.push(tok('punct', `<${slash}`));
          out.push(tok('tag', tagName));
          if (attrs) out.push(tokenizeHTMLTagAttrs(attrs));
          out.push(tok('punct', `${selfClose}>`));
          i += full.length;

          // Embedded <style> or <script> content
          const lowerTag = tagName.toLowerCase();
          if (!slash && !selfClose && (lowerTag === 'script' || lowerTag === 'style')) {
            const closeRe = new RegExp(`</${lowerTag}\\s*>`, 'i');
            const rest = code.slice(i);
            const closeMatch = closeRe.exec(rest);
            if (closeMatch) {
              const inner = rest.slice(0, closeMatch.index);
              if (inner) {
                out.push(lowerTag === 'script' ? tokenizeJS(inner) : tokenizeCSS(inner));
              }
              const closeTag = closeMatch[0];
              const closeName = closeTag.slice(2, -1);
              out.push(tok('punct', '</'));
              out.push(tok('tag', closeName));
              out.push(tok('punct', '>'));
              i += closeMatch.index + closeTag.length;
            }
          }
          continue;
        }
      }

      // HTML entities (&amp;, &nbsp;)
      if (code[i] === '&') {
        const entMatch = code.slice(i).match(/^&(?:#x?[0-9a-fA-F]+|[a-zA-Z]+);/);
        if (entMatch) {
          out.push(tok('constant', entMatch[0]));
          i += entMatch[0].length;
          continue;
        }
      }

      out.push(escapeHtml(code[i]));
      i++;
    }

    return out.join('');
  }

  // ---------- Diff (VS Code style with embedded PHP/HTML/JS/CSS highlighting) ----------
  function detectDiffBlockLang(bodyLines, hintLang) {
    if (hintLang) return hintLang;
    const sample = bodyLines.join('\n');
    if (/<\?(?:php|=)|\$\w+\s*->|\$[a-z_]\w*\s*=/i.test(sample)) return 'php';
    if (/<(?:div|span|meta|link|script|style|button|form|input|table|tr|td|a|p|h[1-6])\b/i.test(sample)) return 'html';
    if (/\b(?:const|let|var|function)\b|\$\(/.test(sample)) return 'js';
    if (/^\s*[.#a-zA-Z-][^{]*\{\s*$|^\s*[a-z-]+\s*:\s*[^;]+;\s*$/m.test(sample)) return 'css';
    return 'text';
  }

  function highlightDiffCodeLine(content, lang, modeState) {
    if (lang === 'js') return tokenizeJS(content);
    if (lang === 'css') return tokenizeCSS(content);
    if (lang === 'html') return tokenizeHTML(content);
    if (lang === 'php') {
      // Track script/style/php blocks inside mixed PHP template hunks
      const trimmed = content.trim();
      if (/<script\b[^>]*>/i.test(content) && !/<\/script>/i.test(content)) {
        const html = tokenizeHTML(content);
        modeState.mode = 'js';
        return html;
      }
      if (/<\/script>/i.test(content)) {
        modeState.mode = 'html';
        return tokenizeHTML(content);
      }
      if (/<style\b[^>]*>/i.test(content) && !/<\/style>/i.test(content)) {
        const html = tokenizeHTML(content);
        modeState.mode = 'css';
        return html;
      }
      if (/<\/style>/i.test(content)) {
        modeState.mode = 'html';
        return tokenizeHTML(content);
      }

      if (modeState.mode === 'js') {
        return tokenizeJS(content);
      }
      if (modeState.mode === 'css') {
        return tokenizeCSS(content);
      }

      // PHP open/close tags on this line
      if (/<\?(?:php|=)?/i.test(content) || /\?>/.test(content)) {
        if (/<\?(?:php|=)?/i.test(content) && !/\?>/.test(content)) {
          modeState.mode = 'php';
        } else if (/\?>/.test(content) && !/<\?(?:php|=)?/i.test(content.slice(content.lastIndexOf('?>')))) {
          modeState.mode = 'html';
        }
        return tokenizePHP(content);
      }

      // If line looks like pure HTML tag / markup, highlight as HTML
      if (/^\s*<\/?[a-zA-Z!][a-zA-Z0-9:-]*[\s>/]/.test(content) || /^\s*<!--/.test(content)) {
        return tokenizeHTML(content);
      }

      // Heuristic for inline JS inside PHP file diff hunks without visible <script>
      if (/\b(?:var|let|const)\s+[a-zA-Z_$]|^\s*\$\(|\bwindow\.|\bdocument\.|\bfunction\s*\(/.test(content) && !/\$[a-zA-Z_]\w*\s*(?:->|\.|=)/.test(content)) {
        return tokenizeJS(content);
      }

      // Heuristic for inline CSS inside PHP file diff hunks without visible <style>
      if (/^\s*(?:#|\.)[a-zA-Z_-][\w-]*.*\{|\b(?:display|position|margin|padding|background|color|border|font-size|width|height)\s*:/.test(trimmed)) {
        return tokenizeCSS(content);
      }

      // Heuristic for pure PHP lines
      if (modeState.mode === 'php' || /\$[a-zA-Z_]\w*|->|::|\b(?:include_once|require_once|define|defined|echo|return|if|else|elseif|foreach|for|array|function_exists|global|static)\b/.test(content)) {
        return tokenizePHPSegment(content);
      }

      return tokenizePHP(content);
    }
    return escapeHtml(content);
  }

  function highlightDiff(code, hintLang) {
    const rawLines = String(code || '').split('\n');
    const codeLines = rawLines
      .filter(l => !/^(?:@@|diff --git |index |--- |\+\+\+ )/.test(l))
      .map(l => (l.startsWith('+') || l.startsWith('-') || l.startsWith(' ') ? l.slice(1) : l));

    const effectiveLang = detectDiffBlockLang(codeLines, hintLang);
    const modeState = { mode: 'auto' };

    const rendered = rawLines.map(line => {
      if (line.startsWith('@@')) {
        modeState.mode = 'auto';
        return `<span class="code-line diff-hunk">${escapeHtml(line)}</span>`;
      }
      if (/^(?:diff --git |index |--- |\+\+\+ )/.test(line)) {
        return `<span class="code-line diff-meta">${escapeHtml(line)}</span>`;
      }
      if (line.startsWith('+')) {
        const rest = line.slice(1);
        const body = highlightDiffCodeLine(rest, effectiveLang, modeState);
        return `<span class="code-line diff-add"><span class="diff-sign">+</span>${body}</span>`;
      }
      if (line.startsWith('-')) {
        const rest = line.slice(1);
        const body = highlightDiffCodeLine(rest, effectiveLang, modeState);
        return `<span class="code-line diff-del"><span class="diff-sign">-</span>${body}</span>`;
      }
      const rest = line.startsWith(' ') ? line.slice(1) : line;
      const body = highlightDiffCodeLine(rest, effectiveLang, modeState);
      return `<span class="code-line diff-ctx"><span class="diff-sign"> </span>${body}</span>`;
    });

    return {
      html: rendered.join('\n'),
      effectiveLang
    };
  }

  // Wrap each line cleanly in <span class="code-line"> while keeping token spans balanced across newlines
  function wrapCodeLines(html) {
    const openStack = [];
    const lines = html.split('\n');
    const wrapped = lines.map(line => {
      const prefix = openStack.join('');
      const tagRe = /<span class="[^"]+">|<\/span>/g;
      let m;
      while ((m = tagRe.exec(line)) !== null) {
        if (m[0] === '</span>') {
          openStack.pop();
        } else {
          openStack.push(m[0]);
        }
      }
      const suffix = '</span>'.repeat(openStack.length);
      return `<span class="code-line">${prefix}${line}${suffix}</span>`;
    });
    return wrapped.join('\n');
  }

  function highlightCode(code, lang) {
    const l = (lang || '').toLowerCase();
    const meta = LANG_META[l];
    let highlighted;

    if (meta) {
      if (meta.key === 'js') highlighted = tokenizeJS(code);
      else if (meta.key === 'php') highlighted = tokenizePHP(code);
      else if (meta.key === 'html') highlighted = tokenizeHTML(code);
      else if (meta.key === 'css') highlighted = tokenizeCSS(code);
      else highlighted = escapeHtml(code);
    } else if (!l || l === 'text' || l === 'plain' || l === 'txt') {
      highlighted = escapeHtml(code);
    } else {
      // Basic fallback for other languages (Python, SQL, Bash, JSON, etc.)
      const escaped = escapeHtml(code);
      const usesHash = ['py', 'python', 'sh', 'bash', 'zsh', 'yaml', 'yml', 'toml', 'ruby', 'rb', 'r'].includes(l);
      const tokenRegex = new RegExp(
        [
          '(\\/\\/[^\\n]*)',
          '(\\/\\*[\\s\\S]*?\\*\\/)',
          '(#[^\\n]*)',
          '(&quot;(?:\\\\.|[^&]|&(?!quot;))*?&quot;)',
          '(&#39;(?:\\\\.|[^&]|&(?!#39;))*?&#39;)',
          '\\b(const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|class|extends|new|try|catch|finally|throw|async|await|import|export|from|default|def|elif|pass|with|as|lambda|yield|true|false|null|undefined|None|True|False|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|JOIN|ORDER|BY|GROUP|LIMIT|CREATE|TABLE)\\b',
          '\\b(\\d+(?:\\.\\d+)?)\\b'
        ].join('|'),
        'g'
      );
      highlighted = escaped.replace(tokenRegex, (match, c1, c2, c3, s1, s2, kw, num) => {
        if (c1 || c2) return `<span class="tok-comment">${match}</span>`;
        if (c3) return usesHash ? `<span class="tok-comment">${match}</span>` : match;
        if (s1 || s2) return `<span class="tok-string">${match}</span>`;
        if (kw) return `<span class="tok-keyword">${match}</span>`;
        if (num) return `<span class="tok-number">${match}</span>`;
        return match;
      });
    }

    return wrapCodeLines(highlighted);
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
    let currentHeadingLang = null;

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
          const langKey = lang.toLowerCase();
          const langMeta = LANG_META[langKey];
          let langLabel = langMeta ? langMeta.label : (lang ? escapeHtml(lang) : 'Text');
          let langBadgeClass = langMeta ? ` code-lang-${langMeta.key}` : '';
          let blockLangClass = langMeta ? ` code-block-${langMeta.key}` : '';
          let highlighted;

          if (langMeta && langMeta.key === 'diff') {
            const diffRes = highlightDiff(codeText, currentHeadingLang);
            highlighted = diffRes.html;
            const innerMeta = LANG_META[diffRes.effectiveLang];
            if (innerMeta) {
              langLabel = `Diff · ${innerMeta.label}`;
              langBadgeClass = ` code-lang-${innerMeta.key}`;
              blockLangClass = ` code-block-diff code-block-${innerMeta.key}`;
            } else {
              blockLangClass = ' code-block-diff';
            }
          } else {
            highlighted = highlightCode(codeText, lang);
          }

          out.push(
            `<div class="code-block${blockLangClass}">` +
              `<div class="code-block-header">` +
                `<span class="code-lang${langBadgeClass}"><span class="code-lang-dot" aria-hidden="true"></span>${langLabel}</span>` +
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
          const inferred = inferLangFromHeading(text);
          if (inferred) {
            currentHeadingLang = inferred;
          } else if (level <= 3) {
            currentHeadingLang = null;
          }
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
