import { layers, pillars, zh } from './chart.mjs';
import { reportHTML } from './report.mjs';

const paths = {
  help: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14m0 3v.2',
  folder: 'M3 19V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v2M3 19l3-9h17l-3 9Z',
  plus: 'M12 4v16M4 12h16',
  edit: 'M15 5l4 4M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1Z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  date: 'M3 6h18v15H3ZM3 10h18M7 3v5m10-5v5',
  close: 'M5 5l14 14M5 19 19 5',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 2v3m0 14v3M2 12h3m14 0h3M17 7l-3 7-7 3 3-7Z',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  connect: 'M10 5 4 17m16 0L14 5M6 19h12M14 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0M6 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0m16 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  next: 'm9 6 6 6-6 6',
  mark: 'M12 1Q13 11 23 12 13 13 12 23 11 13 1 12 11 11 12 1ZM5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
};
export const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const row = (label, content) => content ? `<div><dt>${label}</dt><dd>${content}</dd></div>` : '';
const star = s => `<span>${zh(s.name)}${s.brightness ? `<small>${zh(s.brightness)}</small>` : ''}</span>`;
const banner = (title, seal, sub) => `<div class="banner">
  <h2>${title}<small>${seal}</small></h2><p>${sub}</p></div>`;

function palaceDetails(places, selected, layer) {
  const p = places[selected];
  const natal = layer === 'natal';
  const others = p.related.map(i => places[i]);
  const link = other => `<button data-palace="${other.index}">${other.title}${icon('next')}</button>`;
  const sub = natal ? `大限　${p.decadal.range.join(' – ')} 岁${p.is_body_palace ? '　·　身宫' : ''}`
    : `${layers[layer]}　·　叠本命${zh(p.name).replace(/宫?$/, '宫')}`;
  const borrow = others[0].stars.major.map(s => zh(s.name)).join('、');
  return banner(p.title, p.branch, sub) + `<dl>
    ${row(natal ? '主星' : '本命主星', p.stars.major.map(star).join('') || '空宫' + (borrow ? '，借对宫' + borrow : ''))}
    ${row(natal ? '辅星' : '本命辅星', p.stars.minor.map(star).join('') || '无')}
    ${row(natal ? '杂曜' : '本命杂曜', p.stars.adjective.map(s => zh(s.name)).join('　') || '无')}
    ${row(layers[layer] + '星曜', p.dynamic.map(star).join(''))}
    ${row((natal ? '生年' : layers[layer]) + '四化', p.changes.map(t => zh(t.star + '化' + t.transformation)).join('、'))}
  </dl>
  <div class="section related">
    <h3>${icon('connect')}三方四正</h3>
    <div><span>对宫</span>${link(others[0])}<i class="divide"></i><span>三合</span>${link(others[1])}${link(others[2])}</div>
  </div>`;
}

function pillarDetails(doc, key) {
  const p = doc.bazi.pillars[key];
  return banner(pillars[key], p.combined, '纳音　' + p.na_yin) + `<dl>
    ${row('天干', p.stem + '　' + p.stem_ten_god)}
    ${row('地支', p.branch)}
    ${row('藏干', p.hidden_stems.map((s,i) => `<span>${s} · ${p.branch_ten_gods[i]}</span>`).join(''))}
    ${row('旬空', p.xun_kong)}
    ${row('长生', p.chang_sheng)}
  </dl><div class="section"><h3>${icon('mark')}命宫与胎元</h3><dl>
    ${Object.values(doc.bazi.auxiliary).map((a,i) => row(['胎元','胎息','命宫','身宫'][i],a.value + '　' + a.na_yin)).join('')}
  </dl></div>`;
}

export function detailsHTML(doc, places, selected, layer, report) {
  const info = doc.bazi ? pillarDetails(doc, selected) : palaceDetails(places, selected, layer);
  if (layer !== 'natal') {
    const scope = doc.horoscope.scopes[layer];
    return info + `<div class="section"><h3>${icon('mark')}${layers[layer]}四化</h3><dl>
      ${scope.transformations.map(t => row(zh('化' + t.transformation),
        zh(t.star) + '　' + (places[t.target_palace?.index]?.title ?? '落宫未定'))).join('')}
    </dl></div>`;
  }
  const selector = doc.bazi ? `[data-pillar="${selected}"]` : `[data-palace="${selected}"]`;
  const heading = report.querySelector(`:is(h2,h3,h4,h5,h6) ${selector}`)?.closest('h2,h3,h4,h5,h6');
  const paragraph = heading?.nextElementSibling?.matches('p') ? heading.nextElementSibling
    : report.querySelector(`p ${selector}`)?.closest('p');
  const title = doc.bazi ? pillars[selected] : places[selected].title;
  return info + `<div class="section excerpt">
    <div class="excerpt-title"><h3>${icon('mark')}${title}解读</h3>
      <button class="link" data-tab="report">${report.textContent ? '查看完整报告' : '导入或生成报告'}${icon('arrow')}</button>
    </div>
    ${paragraph ? `<p>${paragraph.innerHTML}</p>` : ''}
  </div>`;
}

export function renderReport(container, doc, markdown, source, period = false) {
  container.innerHTML = `<div class="report-actions">
    <button data-action="read">${icon('folder')}导入报告</button>
    <button data-action="model">${icon('mark')}本机生成</button>
    ${markdown ? `<button data-action="save-report" title="导出报告" aria-label="导出报告">${icon('download')}</button>` : ''}
  </div><p class="note"></p><article></article>`;
  if (period) {
    container.querySelector('.note').textContent = source + ' · 运限报告仅供阅读，不与本命宫位联动。';
    container.querySelector('article').innerHTML = reportHTML(markdown, null);
  } else if (markdown) {
    container.querySelector('.note').textContent = source + ' · 本命解读仅供文化参考';
    container.querySelector('article').innerHTML = reportHTML(markdown, doc.chart?.palaces ?? []);
  } else {
    container.querySelector('.note').textContent = '还没有这张本命盘的报告。可导入 Markdown 或纯文本，也可以使用本机 Ollama 生成报告。';
  }
}
