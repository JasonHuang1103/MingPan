import { positions, zh, layers, pillars } from './chart.mjs';

export const elements = { 甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水',
  寅: '木', 卯: '木', 巳: '火', 午: '火', 辰: '土', 戌: '土', 丑: '土', 未: '土', 申: '金', 酉: '金', 亥: '水', 子: '水' };
const layerKeys = { 本命: 'natal', 原局: 'natal', 大限: 'decadal', 大运: 'decadal', 流年: 'yearly', 流月: 'monthly' };
const pillarKeys = { 年: 'year', 月: 'month', 日: 'day', 时: 'hour' };
const prefix = '(?:(?:本命|原局|大限|流年|流月)的?)?';
const palaceWord = prefix + '(?:命|身|兄弟|夫妻|子女|财帛|疾厄|迁移|仆役|交友|官禄|田宅|福德|父母)宫';
const gods = '比肩|劫财|食神|伤官|偏财|正财|七杀|正官|偏印|正印';
const stems = '甲乙丙丁戊己庚辛壬癸';
const combined = `[${stems}][子丑寅卯辰巳午未申酉戌亥]`;

export function luckLabel(system, layer) {
  return system === 'bazi' && layer === 'decadal' ? '大运' : layers[layer];
}

export function nextDay(date) {
  return new Date(Date.parse(date + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
}

const lunarMonth = '(闰?)(正|十一|十二|[一二三四五六七八九十冬腊])月';
// A month named after its year: 2026 年十一月, 2026 年子月 or 2026 年 7 月. Dates such as 2026 年 2 月 17 日 do not count.
const namedMonth = new RegExp(`(\\d{4})\\s*年(?:农历)?\\s*(?:${lunarMonth}|[${stems}]?([子丑寅卯辰巳午未申酉戌亥])月|(\\d{1,2})\\s*月(?!\\s*[日\\d到至]))`);

function monthOf(title) {
  const [, year, leap, lunar, branch, solar] = title.match(namedMonth) ?? [];
  if (lunar) {
    const n = { 正: 1, 冬: 11, 腊: 12, 十一: 11, 十二: 12 }[lunar] ?? '一二三四五六七八九十'.indexOf(lunar) + 1;
    return { month: `${year}-${String(n).padStart(2, 0)}${leap ? '-leap' : ''}` };
  }
  if (branch) return { year: Number(year), branch };
  return solar && { date: `${year}-${solar.padStart(2, 0)}-15` };
}

// A heading says which chart, layer and period the text below it is about.
// It applies until the next heading of the same or a higher rank.
export function sectionOf(heading, previous, level = 1) {
  const title = zh(heading);
  let base = previous;
  while (base.outer && base.depth >= level) base = base.outer;
  const ziwei = /紫微|斗数/.test(title), bazi = /八字|四柱|大运/.test(title);
  const system = ziwei !== bazi ? (ziwei ? 'ziwei' : 'bazi') : base.system ?? previous.system;
  const layer = /本命|十二宫|四柱/.test(title) ? 'natal' : new RegExp(`流月|[本这]月|农历.+月|${combined}月`).test(title) ? 'monthly'
    : /大限|大运/.test(title) ? 'decadal' : namedMonth.test(title) ? 'monthly' : /流年|\d{4}\s*年/.test(title) ? 'yearly' : base.layer;
  const section = { ...base, system, layer, depth: level, outer: base, overview: /一览|典籍|附录|依据|说明|总览|放在一起/.test(title) };
  const day = title.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  const age = title.match(/(\d{1,3})\s*(?:[-–—~～到至])\s*\d{1,3}\s*岁|虚岁\s*(\d{1,3})/);
  const luck = title.match(new RegExp(`(${combined})\\s*大运|大运[：:\\s]*(${combined})`));
  const year = title.match(/(\d{4})\s*年|流年\s*(\d{4})/);
  if (layer !== base.layer || system !== base.system || day || age || luck || year) {
    for (const key of ['date', 'age', 'year', 'combined', 'month', 'branch']) delete section[key];
  }
  if (layer === 'natal') return section;
  // A period starts part-way through its first day, so look at the day after.
  if (day) section.date = nextDay(`${day[1]}-${day[2].padStart(2, 0)}-${day[3].padStart(2, 0)}`);
  else if (luck) section.combined = luck[1] || luck[2];
  else if (age) section.age = Number(age[1] || age[2]);
  else if (layer === 'monthly' && monthOf(title)) Object.assign(section, monthOf(title));
  else if (year) section.year = Number(year[1] || year[2]);
  return section;
}

export function starIndex(doc) {
  const stars = {};
  for (const p of doc.chart.palaces) {
    for (const s of Object.values(p.stars).flat()) stars[zh(s.name)] = { star: zh(s.name), brightness: s.brightness && zh(s.brightness), index: p.index };
  }
  return stars;
}

const palaceAt = (list, word) => list.findIndex(p => p.title === word.replace('交友', '仆役'));

function flight(doc, from, change, to, star) {
  const all = doc.ziwei_addon.transformations.palace_stem_flights.find(f => f.source_palace.index === from)?.flights;
  const found = all?.find(f => zh(f.transformation) === change);
  if (!found) return null;
  return { type: 'flight', layer: 'natal', from, index: found.target_palace?.index, change, star: zh(found.star),
    ok: !!found.target_palace && (to === undefined || found.target_palace.index === to) && (!star || zh(found.star) === star) };
}

function transformation(list, layer, star, change) {
  const p = list.find(p => p.changes.some(c => zh(c.star) === star && zh(c.transformation) === change));
  return p && { type: 'change', layer, index: p.index, star, change, ok: true };
}

// "官禄宫的宫干让天机化忌飞入…": the palace named last before the star is the source.
function namedFlight(doc, before, star, change) {
  const list = positions(doc, 'natal');
  const sources = list.map(p => flight(doc, p.index, change, undefined, star)).filter(f => f?.ok);
  const said = f => before.lastIndexOf(list[f.from].title.slice(0, -1));
  sources.sort((a, b) => said(b) - said(a));
  return sources.length && (said(sources[0]) >= 0 || sources.length === 1) ? sources[0] : null;
}

// Find chart facts named in the text. Every result is looked up in the chart.
export function ziweiMatcher(doc, layer = 'natal') {
  const stars = starIndex(doc);
  const lists = { natal: positions(doc, 'natal') };
  const at = key => lists[key] ??= doc.horoscope && positions(doc, key);
  const names = Object.keys(stars).sort((a, b) => b.length - a.length).join('|').replace('紫微', '紫微(?!斗数|盘)');
  const pattern = new RegExp(`(?<from>${palaceWord})(?:的?宫干.?)?[，、]?飞?(?:出)?(?<by>${names})?化(?<fly>[禄权科忌])[，、]?(?:飞|落|再)?入(?:对宫)?(?<to>${palaceWord})`
    + `|(?<star>${names})(?:(?<when>生年|本命|大限|流年|流月|自)?化(?<change>[禄权科忌]))?|(?<palace>${palaceWord})`, 'g');
  function place(word) {
    const [, scope, name] = word.match(/^(本命|原局|大限|流年|流月)?的?(.+)$/);
    const key = scope ? layerKeys[scope] : layer;
    const list = at(name === '身宫' ? 'natal' : key);
    if (!list) return null;
    return name === '身宫' ? { index: list.findIndex(p => p.is_body_palace), layer: 'natal' } : { index: palaceAt(list, name), layer: key };
  }
  return text => [...zh(text).matchAll(pattern)].map(m => {
    const g = m.groups;
    const before = zh(text).slice(0, m.index);
    // The layer can stand on either side of the star: 流年天同化禄 or 天同流年化禄.
    if (g.change) g.when ??= before.match(/(生年|本命|大限|流年|流月)的?$/)?.[1];
    let item;
    if (g.from) {
      const from = place(g.from), to = place(g.to);
      item = from && to && flight(doc, from.index, g.fly, to.index, g.by);
    } else if (g.when === '自') {
      item = flight(doc, stars[g.star].index, g.change, stars[g.star].index, g.star);
    } else if (g.change) {
      if (!g.when && /(?:宫干.{0,3}|干使|让|使)$/.test(before)) item = namedFlight(doc, before, g.star, g.change);
      const key = g.when ? layerKeys[g.when] ?? 'natal' : null;
      // Without a stated layer, the section comes first, then the natal chart and longer periods.
      for (const k of key ? [key] : [layer, 'natal', 'decadal', 'yearly', 'monthly']) {
        item ||= at(k) && transformation(at(k), k, g.star, g.change);
      }
      if (!g.when) item ||= namedFlight(doc, before, g.star, g.change);
      item ||= { type: 'change', layer: key ?? layer, index: stars[g.star].index, star: g.star, change: g.change, ok: false };
    } else if (g.star) {
      item = { type: 'star', layer: 'natal', ...stars[g.star], ok: true };
    } else {
      const p = place(g.palace);
      item = p && p.index >= 0 && { type: 'palace', ...p, ok: true };
    }
    // "不能写成太阳化忌" is a denial, not a mistake to point out.
    if (item && !item.ok && /(?:不能|并非|不是)[^，。；]*$/.test(before)) return null;
    return item && { ...item, at: m.index, text: m[0] };
  }).filter(Boolean);
}

export function luckAt(luck, target, layer) {
  if (!luck || layer === 'natal') return {};
  const now = target.date + ' ' + target.time;
  const during = item => `${item.valid.start.date} ${item.valid.start.time}` <= now && now < `${item.valid.end.date} ${item.valid.end.time}`;
  const year = luck.years.find(during);
  const found = { decadal: luck.decades.find(during) };
  if (layer !== 'decadal') found.yearly = year;
  if (layer === 'monthly') found.monthly = year?.months.find(during);
  return Object.fromEntries(Object.entries(found).filter(([, p]) => p));
}

function cellsOf(all) {
  return Object.entries(all).flatMap(([key, p]) => [
    { id: key + '.stem', char: p.stem, god: p.stem_ten_god, key },
    ...p.hidden_stems.map((char, i) => ({ id: `${key}.h${i}`, char, god: p.branch_ten_gods[i], key })),
  ]);
}
const branchCells = (key, p) => [key + '.branch', ...p.hidden_stems.map((_, i) => `${key}.h${i}`)];
const relationCells = p => (p.relations ?? []).flatMap(r => r.with.map(ref => {
  const [, pillar, part] = ref.split('/');
  return pillarKeys[pillar[0]] + (part === '天干' ? '.stem' : '.branch');
}));

// Highlight one or more stems and join each visible stem to the hidden stems of its element.
function stemItem(all, own) {
  const cells = cellsOf(all);
  const roots = own.filter(c => c.id.endsWith('.stem')).flatMap(c =>
    cells.filter(h => !h.id.endsWith('.stem') && elements[h.char] === elements[c.char]).map(h => [c.id, h.id]));
  return own.length > 0 && { type: 'stem', own: own.map(c => c.id), lines: roots, cells: [...new Set([...own.map(c => c.id), ...roots.map(r => r[1])])], ok: true };
}
function pillarItem(all, key, part) {
  const p = all[key];
  if (!p) return null;
  if (part === 'stem') return stemItem(all, cellsOf(all).filter(c => c.id === key + '.stem'));
  if (part === 'branch') return { type: 'branch', key, cells: branchCells(key, p), lines: [], ok: true };
  const linked = [...new Set(relationCells(p))];
  return { type: 'pillar', key, cells: [key + '.stem', key + '.branch', ...linked],
    lines: linked.map(id => [key + id.slice(id.indexOf('.')), id]), ok: true };
}

export function baziMatcher(doc, layer = 'natal', luck = {}) {
  const all = { ...doc.bazi.pillars, ...luck };
  const cells = cellsOf(all);
  const pattern = new RegExp(`(?<luck>大运|流年|流月)|(?<pillar>[年月日时])柱|(?<order>月令)|(?<self>日主|日元)|(?<side>[年月日时])(?<part>[干支])(?!支)|(?<god>${gods})|(?<char>[${stems}])(?=[木火土金水])`, 'g');
  return text => [...zh(text).matchAll(pattern)].map(m => {
    const g = m.groups;
    let item;
    if (g.luck) item = pillarItem(all, layerKeys[g.luck]);
    else if (g.pillar) item = pillarItem(all, pillarKeys[g.pillar]);
    else if (g.order) item = pillarItem(all, 'month', 'branch');
    else if (g.self) item = pillarItem(all, 'day', 'stem');
    else if (g.side) item = pillarItem(all, pillarKeys[g.side], g.part === '干' ? 'stem' : 'branch');
    else item = stemItem(all, cells.filter(c => g.god ? c.god === g.god : c.char === g.char));
    return item && { ...item, layer, at: m.index, text: m[0] };
  }).filter(Boolean);
}

// Pointers used in a report's .依据.json, such as 紫微:本命/命宫/天府 or 八字:流年/2026/地支.
export function parsePointer(ref) {
  const [, system, rest] = zh(ref).match(/^(紫微|八字):(.+)$/) ?? [];
  if (!system) return null;
  const [scope, ...path] = rest.split('/');
  const layer = layerKeys[scope];
  if (!layer) return null;
  const section = { system: system === '紫微' ? 'ziwei' : 'bazi', layer };
  if (layer !== 'natal') {
    const period = path.shift() ?? '';
    if (section.system === 'bazi' && layer === 'decadal') section.step = Number(period);
    else if (layer === 'decadal') section.age = parseInt(period, 10);
    else if (section.system === 'bazi' && layer === 'monthly') { section.year = Number(period); section.branch = path.shift(); }
    else if (layer === 'monthly') section.month = period;
    else section.year = Number(period);
  }
  return { section, path };
}

export function pointerItem(pointer, doc, luck = {}) {
  const { section: { system, layer }, path } = pointer;
  let item;
  if (system === 'bazi') {
    const all = { ...doc.bazi.pillars, ...luck };
    const key = layer === 'natal' ? pillarKeys[path.shift()?.[0]] : layer;
    const [part, char] = path;
    if (part === '藏干') item = stemItem(all, cellsOf(all).filter(c => c.key === key && !c.id.endsWith('.stem') && c.char === char));
    else item = pillarItem(all, key, { 天干: 'stem', 地支: 'branch' }[part]);
  } else {
    const list = positions(doc, layer), stars = starIndex(doc);
    const [a, b, c] = path;
    if (a === '飞化') item = flight(doc, palaceAt(list, b), c?.slice(-1));
    else if (/四化$/.test(a)) item = transformation(list, layer, b?.slice(0, -2), b?.slice(-1));
    else if (palaceAt(list, a ?? '') >= 0) {
      const index = palaceAt(list, a);
      item = b ? stars[b]?.index === index && { type: 'star', ...stars[b], ok: true } : { type: 'palace', index, ok: true };
    }
  }
  return item ? { layer, ...item } : null;
}

const starText = s => zh(s.name) + (s.brightness ? `（${zh(s.brightness)}）` : '');

// The steps behind a highlighted fact, in the order a reader would check them.
export function explain(item, doc, luck = {}, period = '') {
  if (doc.bazi) {
    const all = { ...doc.bazi.pillars, ...luck };
    const label = key => pillars[key]?.[0] ?? luckLabel('bazi', key);
    const cells = Object.fromEntries(cellsOf(all).map(c => [c.id, c]));
    const where = id => id.endsWith('.stem') ? `${label(cells[id].key)}干${cells[id].char}` : `${label(cells[id].key)}支${all[cells[id].key].branch}中藏${cells[id].char}`;
    if (item.type === 'stem') {
      const visible = item.own.some(id => id.endsWith('.stem'));
      const roots = [...new Set(item.lines.map(l => l[1]))];
      return ['位置：' + item.own.map(id => `${where(id)}（${cells[id].god}）`).join('、'),
        !visible ? '没有透出天干，只在地支里' : roots.length ? '根气：' + roots.map(where).join('，') + '，五行相同' : '根气：地支藏干里没有相同五行'];
    }
    const p = all[item.key];
    return [`干支：${p.combined}，纳音${p.na_yin}`, `天干${p.stem}：${p.stem_ten_god}`,
      `地支${p.branch}藏：${p.hidden_stems.map((s, i) => `${s}（${p.branch_ten_gods[i]}）`).join('、')}`, `日主在${p.branch}：${p.chang_sheng}`,
      ...(p.relations?.length ? ['与本命：' + p.relations.map(r => `${r.characters}${r.type}（${r.with.map(w => w.split('/').slice(1).join('')).join('、')}）`).join('，')] : [])];
  }
  const natal = positions(doc, 'natal'), list = positions(doc, item.layer);
  const name = layers[item.layer];
  const p = list[item.index], n = natal[item.index], opposite = natal[n.related[0]];
  const major = q => q.stars.major.map(starText).join('、') || '没有主星';
  const place = `${item.layer === 'natal' ? '' : name}${p.title}（${p.branch}）${item.layer === 'natal' ? '' : '，叠本命' + n.title}`;
  if (item.type === 'flight') {
    const from = natal[item.from];
    return [`起点：${from.title}的宫干是${from.heavenly_stem}`, `${from.heavenly_stem}干使${item.star}化${item.change}`,
      item.from === item.index ? `${item.star}就在${n.title}，所以是自化${item.change}` : `${item.star}坐在${n.title}（${n.branch}），所以化${item.change}飞入${n.title}`];
  }
  if (item.type === 'change') {
    if (!item.ok) return [`${item.star}坐在本命${n.title}（${n.branch}）`, `排盘数据里没有${name}的${item.star}化${item.change}`];
    const stem = item.layer === 'natal' ? doc.chart.chinese_date[0] : doc.horoscope.scopes[item.layer].heavenly_stem;
    return [`起因：${item.layer === 'natal' ? '出生年' : period || name}天干是${stem}，${stem}干使${item.star}化${item.change}`, `落点：${place}`,
      `牵动对宫：${list[p.related[0]].title}，${major(opposite)}`];
  }
  if (item.type === 'star') {
    const mates = [...n.stars.major, ...n.stars.minor].filter(s => zh(s.name) !== item.star).map(starText);
    return [`位置：本命${n.title}（${n.branch}）`, ...(item.brightness ? [`亮度：${item.brightness}`] : []),
      `同宫：${mates.join('、') || '没有其他主星、辅星'}`, `对宫：${opposite.title}，${major(opposite)}`];
  }
  return [`位置：${place}`, `主星：${major(n)}`, ...(n.stars.major.length ? [] : [`借星：看对宫${opposite.title}的${major(opposite)}，星仍在原宫`]),
    `辅星：${n.stars.minor.map(starText).join('、') || '无'}`, `三方四正：${p.related.map(i => list[i].title).join('、')}`];
}

export function itemTitle(item) {
  if (item.type === 'flight') return `${item.star}化${item.change}`;
  if (item.type === 'change') return `${layers[item.layer]}${item.star}化${item.change}`;
  return item.star || item.text || '依据';
}
