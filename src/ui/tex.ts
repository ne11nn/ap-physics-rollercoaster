import katex from 'katex';
import 'katex/dist/katex.min.css';

// Render a LaTeX string to an HTML string. throwOnError:false means a typo in
// an equation degrades to a red error token instead of crashing the UI.
export function tex(latex: string, display = false): string {
  return katex.renderToString(latex, {
    throwOnError: false,
    displayMode: display,
    output: 'html',
  });
}

// Render prose that contains inline math delimited by single `$…$`. Prose
// segments are HTML-escaped; math segments are KaTeX-rendered inline. Use this
// for level concept/hint text so authors can write "$h_{min}=2.5\rho$" inline.
export function renderMixed(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const start = text.indexOf('$', i);
    if (start === -1) {
      out += escapeHtml(text.slice(i));
      break;
    }
    out += escapeHtml(text.slice(i, start));
    const end = text.indexOf('$', start + 1);
    if (end === -1) {
      out += escapeHtml(text.slice(start));
      break;
    }
    const mathHtml = tex(text.slice(start + 1, end), false);
    // Keep trailing punctuation attached to inline math so it never orphans onto
    // its own line — KaTeX renders inline-block, which otherwise permits a line
    // break between the formula and a following "." or ",".
    const after = text[end + 1] ?? '';
    if (/[.,;:!?)]/.test(after)) {
      out += `<span class="rc-nowrap">${mathHtml}${escapeHtml(after)}</span>`;
      i = end + 2;
    } else {
      out += mathHtml;
      i = end + 1;
    }
  }
  return out;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
