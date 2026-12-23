const palaceLabel = /(命|身|兄弟|夫妻|子女|[財财]帛|疾厄|[遷迁]移|[僕仆]役|交友|官[祿禄]|田宅|福德|父母)[宮宫]/g;
const aliases = { 财帛: '財帛', 迁移: '遷移', 仆役: '僕役', 交友: '僕役', 官禄: '官祿' };
const pillars = { 年: 'year', 月: 'month', 日: 'day', 時: 'hour', 时: 'hour' };

function cells(line) {
  return line.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
}

export function reportHTML(markdown, palaces) {
  const indices = new Map();
  for (const { name, index, is_body_palace } of palaces ?? []) {
    if (!Number.isInteger(index) || index < 0 || index >= 12) continue;
    indices.set(name.replace(/[宮宫]$/, ''), index);
    if (is_body_palace === true) indices.set('身', index);
  }

  // Only fixed labels and validated indices can enter generated attributes.
  function inline(text) {
    const safe = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    if (!palaces) return safe;
    if (!palaces.length) {
      return safe.replace(/([年月日时時])柱/g, (label, name) =>
        `<button type="button" data-pillar="${pillars[name]}">${label}</button>`);
    }
    return safe.replace(palaceLabel, (label, name) => {
      const index = indices.get(aliases[name] ?? name);
      return index === undefined ? label : `<button type="button" data-palace="${index}">${label}</button>`;
    });
  }

  const row = (line, tag) => '<tr>' + cells(line).map(cell =>
    `<${tag}>${inline(cell)}</${tag}>`).join('') + '</tr>';
  const lines = markdown.split(/\r\n?|\n/).map(line => line.trim());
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

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (item) {
      html += `<li>${inline(item[2])}</li>`;
    } else if (heading) {
      const level = Math.min(6, heading[1].length + 1);
      html += `<h${level}>${inline(heading[2])}</h${level}>`;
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
