// Small Markdown renderer for the lab's own lesson files.
const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function renderInline(text) {
  const codes = [];
  const held = text.replaceAll('\u0000', '').replace(/`` (.+?) ``|`([^`]+)`/g, (_, a, b) => `\u0000${codes.push(a ?? b) - 1}\u0000`);
  return escapeHtml(held)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+|#[\w/-]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${escapeHtml(codes[i])}</code>`);
}

const cells = (line) =>
  line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => renderInline(c.trim().replaceAll('\\|', '|')));

export function renderMarkdown(source) {
  const lines = source.split('\n');
  const out = [];
  let i = 0;
  const takeWhile = (test) => {
    const taken = [];
    while (i < lines.length && test(lines[i])) taken.push(lines[i++]);
    return taken;
  };
  const isBlock = (l) => /^(#{1,4} |```|\||> |[-*] |\d+\. )/.test(l);

  while (i < lines.length) {
    const line = lines[i];
    const heading = /^(#{1,4}) (.+)/.exec(line);
    if (!line.trim()) i++;
    else if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      i++;
    } else if (line.startsWith('```')) {
      i++;
      const code = takeWhile((l) => !l.startsWith('```'));
      i++;
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
    } else if (line.startsWith('|')) {
      const [head, , ...rows] = takeWhile((l) => l.startsWith('|')).map(cells);
      const row = (tag, r) => `<tr>${r.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
      out.push(`<div class="table"><table><thead>${row('th', head)}</thead><tbody>${rows.map((r) => row('td', r)).join('')}</tbody></table></div>`);
    } else if (line.startsWith('> ')) {
      out.push(`<blockquote>${renderInline(takeWhile((l) => l.startsWith('> ')).map((l) => l.slice(2)).join(' '))}</blockquote>`);
    } else if (/^([-*]|\d+\.) /.test(line)) {
      const tag = /^\d/.test(line) ? 'ol' : 'ul';
      const start = tag === 'ol' ? ` start="${parseInt(line, 10)}"` : '';
      const items = takeWhile((l) => /^([-*]|\d+\.) /.test(l)).map((l) => l.replace(/^([-*]|\d+\.) /, ''));
      out.push(`<${tag}${start}>${items.map((t) => `<li>${renderInline(t).replace(/^\[ \] /, '<span class="box"></span>')}</li>`).join('')}</${tag}>`);
    } else {
      const text = [lines[i++], ...takeWhile((l) => l.trim() && !isBlock(l))];
      out.push(`<p>${renderInline(text.join(' '))}</p>`);
    }
  }
  return out.join('\n');
}
