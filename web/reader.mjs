import { layers, pillars, zh } from './chart.mjs';
import { explain, itemTitle } from './evidence.mjs';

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

const luckNames = { decadal: '大运', yearly: '流年', monthly: '流月' };

function pillarDetails(doc, key, luck) {
  const p = doc.bazi.pillars[key] ?? luck[key];
  return banner(pillars[key] ?? luckNames[key], p.combined, '纳音　' + p.na_yin) + `<dl>
    ${row('天干', p.stem + '　' + p.stem_ten_god)}
    ${row('地支', p.branch)}
    ${row('藏干', p.hidden_stems.map((s,i) => `<span>${s} · ${p.branch_ten_gods[i]}</span>`).join(''))}
    ${row('旬空', p.xun_kong)}
    ${row('长生', p.chang_sheng)}
    ${row('与本命', (p.relations ?? []).map(r => `<span>${r.characters}${r.type}</span>`).join(''))}
  </dl><div class="section"><h3>${icon('mark')}命宫与胎元</h3><dl>
    ${Object.values(doc.bazi.auxiliary).map((a,i) => row(['胎元','胎息','命宫','身宫'][i],a.value + '　' + a.na_yin)).join('')}
  </dl></div>`;
}

export function detailsHTML(doc, places, selected, layer, luck, excerpt, hasReport) {
  let info = doc.bazi ? pillarDetails(doc, selected, luck) : palaceDetails(places, selected, layer);
  if (doc.chart && layer !== 'natal') {
    const scope = doc.horoscope.scopes[layer];
    info += `<div class="section"><h3>${icon('mark')}${layers[layer]}四化</h3><dl>
      ${scope.transformations.map(t => row(zh('化' + t.transformation),
        zh(t.star) + '　' + (places[t.target_palace?.index]?.title ?? '落宫未定'))).join('')}
    </dl></div>`;
  }
  const title = doc.bazi ? pillars[selected] ?? luckNames[selected] : places[selected].title;
  return info + `<div class="section excerpt">
    <div class="excerpt-title"><h3>${icon('mark')}${title}解读</h3>
      <button class="link" data-tab="report">${hasReport ? '查看完整报告' : '导入或生成报告'}${icon('arrow')}</button>
    </div>
    ${excerpt ? `<p>${excerpt}</p>` : hasReport ? '<p class="note">报告没有专门写这一处。</p>' : ''}
  </div>`;
}

const steps = (item, doc, luck, period) => `<ol>${explain(item, doc, luck, period).map(line => `<li>${line}</li>`).join('')}</ol>`;
const closeButton = `<button type="button" class="square" data-action="close-evidence" aria-label="收起依据">${icon('close')}</button>`;

export function evidenceCard(item, doc, luck, period) {
  return `<h4>${itemTitle(item)}${closeButton}</h4>${steps(item, doc, luck, period)}
    <p class="note">${item.ok ? '以上取自排盘数据。' : '报告的写法在排盘数据里找不到对应，请核对。'}</p>`;
}

// A judgement from the report's evidence file: chart pointers, then the texts it cites.
export function sourceCard(entry) {
  const card = document.createElement('div');
  card.innerHTML = `<h4>这句话的依据${closeButton}</h4><div class="points" role="group" aria-label="命盘依据"></div><div class="fact"></div>
    <div class="points" role="group" aria-label="典籍依据"></div><blockquote hidden></blockquote>`;
  const [facts, books] = card.querySelectorAll('.points');
  const add = (group, text, action, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.dataset.action = action;
    button.dataset.index = i;
    group.append(button);
  };
  entry.命盘.forEach((ref, i) => add(facts, ref.replace(/^(紫微|八字):/, '').replaceAll('/', ' · '), 'point', i));
  entry.典籍.forEach((ref, i) => add(books, '《' + ref.replaceAll('/', ' · ') + '》', 'book', i));
  return card;
}
export const factHTML = (item, doc, luck, period) => `${item.star ? `<h5>${itemTitle(item)}</h5>` : ''}${steps(item, doc, luck, period)}`;

export function renderReport(container, html, note, { exportable, canGenerate, claude }) {
  container.innerHTML = `<div class="report-actions">
    <button data-action="read">${icon('folder')}导入报告</button>
    ${canGenerate ? `<button data-action="model">${icon('mark')}本机生成</button>` : ''}
    ${claude ? `<button data-action="claude">${icon('mark')}${claude}</button>` : ''}
    ${exportable ? `<button data-action="save-report" title="导出报告" aria-label="导出报告">${icon('download')}</button>` : ''}
  </div><p class="note"></p><article></article>`;
  container.querySelector('.note').textContent = note;
  container.querySelector('article').innerHTML = html;
}
