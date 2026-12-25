import { sectionOf } from './evidence.mjs';

function cells(line) {
  return line.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
}

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Headings, including the bold one-line titles used by some reports.
function headingOf(line) {
  const heading = line.match(/^(#{1,6})\s+(.+)$/);
  if (heading) return { level: heading[1].length, title: heading[2] };
  const bold = line.match(/^\*\*([^*]{2,30})\*\*$/);
  return bold && { level: 3, title: bold[1] };
}
const linesOf = markdown => markdown.split(/\r\n?|\n/).map(line => line.trim());

export function reportSections(markdown, start) {
  const sections = [start];
  for (const line of linesOf(markdown)) {
    const heading = headingOf(line);
    if (heading) sections.push(sectionOf(heading.title, sections.at(-1), heading.level));
  }
  return sections;
}

// link(text, sectionNumber) returns [{ at, text, id, className, label }]. Only escaped text and those numeric ids reach the markup.
export function reportHTML(markdown, link = () => []) {
  let section = 0;
  function inline(text) {
    let html = '', end = 0;
    for (const { at, text: words, id, className = '', label = words } of link(text, section)) {
      if (at < end) continue;
      html += escape(text.slice(end, at)) + `<button type="button" class="ev${className}" data-ev="${id}" aria-expanded="false">${escape(label)}</button>`;
      end = at + words.length;
    }
    return (html + escape(text.slice(end))).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }

  const row = (line, tag) => '<tr>' + cells(line).map(cell =>
    `<${tag}>${inline(cell)}</${tag}>`).join('') + '</tr>';
  const lines = linesOf(markdown);
  let html = '';
  let list = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const item = line.match(/^([-*+]|\d+\.)\s+(.+)$/);
    const tag = item ? (item[1].endsWith('.') ? 'ol' : 'ul') : '';
    if (list && tag !== list) html += `</${list}>`;
    if (tag && tag !== list) html += `<${tag}>`;
    list = tag;
    if (!line) continue;

    const heading = headingOf(line);
    if (heading) section++;
    if (item) {
      html += `<li>${inline(item[2])}</li>`;
    } else if (heading) {
      const level = Math.min(6, heading.level + 1);
      html += `<h${level} data-section="${section}">${inline(heading.title)}</h${level}>`;
    } else if (line.includes('|') && lines[i + 1]?.includes('|') &&
        cells(lines[i + 1]).every(cell => /^:?-+:?$/.test(cell))) {
      html += `<div class="report-table"><table><thead>${row(line, 'th')}</thead><tbody>`;
      i++;
      while (lines[i + 1]?.includes('|')) html += row(lines[++i], 'td');
      html += '</tbody></table></div>';
    } else {
      html += `<p>${inline(line)}</p>`;
    }
  }
  return list ? html + `</${list}>` : html;
}
