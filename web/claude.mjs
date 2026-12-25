import { positions, layers, zh } from './chart.mjs';
import { elements, luckAt } from './evidence.mjs';
import { natalFacts } from './model.mjs';
import { ziweiPeriods } from './periods.mjs';

// Reports written by Claude, on the private claude.ai page only. Nothing here runs in the local app.
const model = 'claude-opus-5-6';
const divider = '===依据===';

export async function connect() {
  const [sample, db] = await Promise.all(['sample', 'db'].map(name => globalThis.claude?.use(name).catch(() => null)));
  return { sample, db };
}

// One saved report per birth and system. The path allows no slash inside a name.
export function reportId({ date, time, gender, longitude, time_zone }, system) {
  return [date, time, gender ?? 'unknown', longitude, time_zone.replaceAll('/', '~'), system].join('_');
}

export async function loadReport(db, id) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error()), 10000); });
  try {
    const found = await Promise.race([db.doc('reports/' + id).get(), late]);
    if (found.exists) return found.data();
    // Not in this browser's copy says nothing about the stored one.
    if (found.metadata.fromCache) throw new Error();
    return null;
  } catch {
    throw new Error('没能读取已生成的报告，请检查网络后刷新页面。');
  } finally { clearTimeout(timer); }
}

export const saveReport = (db, id, report) => db.doc('reports/' + id).set(report);

function scopeFacts(doc, layer) {
  const natal = positions(doc, 'natal'), list = positions(doc, layer);
  const seats = list.map((p, i) => p.title + '在本命' + natal[i].title);
  const changes = list.flatMap((p, i) => p.changes.map(c => `${zh(c.star)}化${zh(c.transformation)}落${layers[layer]}${p.title}（本命${natal[i].title}）`));
  return `${seats.join('，')}。${layers[layer]}四化：${changes.join('，')}。`;
}

// horoscopeAt(target) and monthsOf(year) come from the page, which already knows how to calculate them.
async function ziweiFacts(doc, target, horoscopeAt, monthsOf) {
  const list = positions(doc, 'natal');
  const flights = doc.ziwei_addon.transformations.palace_stem_flights.map(f => `${list[f.source_palace.index].title}（宫干${f.heavenly_stem}）：`
    + f.flights.filter(x => x.target_palace).map(x => `${zh(x.star)}化${zh(x.transformation)}入${list[x.target_palace.index].title}`).join('，'));
  const now = await horoscopeAt(target);
  const age = now.horoscope.scopes.age.nominal_age;
  const year = doc.chart.calculation_lunar_date_details.year + age - 1;
  const lines = async (layer, periods, ref) => (await Promise.all(periods.map(async p => {
    // The chart engine stops at the last decade, so a later year is left out.
    const at = await horoscopeAt(p.target).catch(() => null);
    return at && `${ref(p)}${p.current ? '（当前）' : ''}：${scopeFacts(at, layer)}`;
  }))).filter(Boolean);
  const decades = ziweiPeriods(now, 'decadal', target);
  const years = Array.from({ length: 10 }, (_, i) => ({ year: year + i, target: { date: year + i + '-07-01', time: '12:00' }, current: !i }));
  const months = (await Promise.all([year, year + 1].map(async y => (await monthsOf(y)).map(m => ({ ...m, year: y }))))).flat();
  const at = months.findLastIndex(m => m.start <= target.date);
  const next = months.slice(Math.max(at, 0), at + 13).map((m, i) => ({ ...m, target: { date: m.start, time: '12:00' }, current: !i }));
  return [
    `五行局${zh(doc.chart.five_elements_class)}，命主${zh(doc.chart.soul)}，身主${zh(doc.chart.body)}。当前虚岁 ${age}。`,
    '【本命十二宫】', zh(natalFacts(doc)), '【宫干飞化】', ...flights,
    '【大限】', ...await lines('decadal', decades, p => `紫微:大限/${p.label.match(/\d+/)[0]}，${p.label}，${p.note}`),
    '【流年】', ...await lines('yearly', years, p => `紫微:流年/${p.year}`),
    '【流月，农历】', ...await lines('monthly', next, m =>
      `紫微:流月/${m.year}-${String(m.month).padStart(2, 0)}${m.leap ? '-leap' : ''}，${m.start} 起`),
  ].join('\n');
}

const pillarFacts = p => `${p.combined}，天干${p.stem_ten_god}，藏干${p.hidden_stems.map((stem, i) => stem + p.branch_ten_gods[i]).join('、')}`
  + `，日主${p.chang_sheng}，纳音${p.na_yin}。`
  + p.relations.map(r => `${r.characters}${r.type}（${r.with.map(ref => ref.replace('八字:本命/', '').replace('/', '')).join('、')}）`).join('，');

function baziFacts(doc, luck, target) {
  const lines = ['【本命四柱】', natalFacts(doc)];
  if (!luck) return lines.concat('没有性别资料，不能排大运、流年和流月，只写本命。').join('\n');
  const found = luckAt(luck, target, 'monthly');
  const at = luck.years.indexOf(found.yearly);
  const months = luck.years.slice(at, at + 2).flatMap(y => y.months);
  const month = months.indexOf(found.monthly);
  const day = item => item.valid.start.date + ' 起';
  const current = item => Object.values(found).includes(item) ? '（当前）' : '';
  return [...lines,
    '【大运】', ...luck.decades.map(d => `${d.ref}${current(d)}，${day(d)}：${pillarFacts(d)}`),
    '【流年】', ...luck.years.slice(at, at + 10).map(y => `${y.ref}${current(y)}，虚岁 ${y.nominal_age}，在第 ${y.decade_indexes.join('、') || '0'} 步大运：${pillarFacts(y)}`),
    '【流月】', ...months.slice(month, month + 13).map(m => `${m.ref}${current(m)}，${day(m)}：${pillarFacts(m)}`),
  ].join('\n');
}

// 穷通宝鉴 is ordered by birth month and day stem: 三秋丙火, 七月丙火, 五六月甲木.
export function monthPassages(sources, doc) {
  const { month, day } = doc.bazi.pillars;
  const n = '寅卯辰巳午未申酉戌亥子丑'.indexOf(month.branch);
  const name = '正,二,三,四,五,六,七,八,九,十,十一,十二'.split(',')[n];
  const subject = day.stem + elements[day.stem];
  return Object.fromEntries(Object.entries(sources).filter(([ref]) => {
    const [, when, who] = ref.match(/^穷通宝鉴\/(.+)(..)$/) ?? [];
    return who === subject && (when === '三' + '春夏秋冬'[Math.floor(n / 3)] || when === name + '月'
      || (/^[正二三四五六七八九]{2}月$/.test(when) && when.includes(name)));
  }));
}

const rules = {
  ziwei: `报告标题写“# 紫微斗数命盘分析”，随后依次使用这些标题：
## 总体判断
## 紫微本命（下设“### 命宫”“### 官禄宫”等三级标题，十二宫都要写到，命宫、官禄宫、财帛宫、夫妻宫写得最细）
## 大限（每个重要大限一个三级标题，格式“### 32–41 岁大限”，当前大限写得最细）
## 流年（今年、明年和十年内另外两个关键年份，格式“### 2026 年流年”）
## 流月（当前月和下个月，再加十二个月内最好和最差的月份，格式“### 2026 年农历十一月”）
取法：宫位、星曜组合、亮度、三方四正、四化和宫干飞化合看，不凭单星下结论。无主星的宫借对宫的星，要说明是借，不能说坐守。
这次没有提供紫微典籍原文，所以不要引用古书原句，“典籍”一律写空数组。
“命盘”指向的写法：紫微:本命/命宫/天府，紫微:本命/生年四化/天同化忌，紫微:本命/飞化/官禄宫/化忌，紫微:大限/32/大限四化/天机化禄，紫微:大限/32/命宫，紫微:流年/2026/流年四化/天同化禄，紫微:流月/2026-11/流月四化/天同化禄。大限用起始虚岁。`,
  bazi: `报告标题写“# 八字命盘分析”，随后依次使用这些标题：
## 总体判断
## 八字本命（下设三级标题，写日主旺衰、格局、用神喜忌、十神与六亲、事业财运、感情）
## 大运（每步重要大运一个三级标题，格式“### 甲子大运”，当前大运写得最细）
## 流年（今年、明年和十年内另外两个关键年份，格式“### 2026 年流年”）
## 流月（当前月和下个月，再加十二个月内最好和最差的月份，格式“### 2026 年子月”）
取法：写明旺衰依据的月令、通根和透干，说明用扶抑还是调候。两种取法结论不同时要讲明差别和本次采用哪一种。合化是否成立属于你的推论，要说清条件。
下面提供的《穷通宝鉴》原文可以引用。引用时逐字照抄，放进「」，并说明原文成立的前提这个盘有没有。不利的断语也要引。没有提供的书不要引原句。
“命盘”指向的写法：八字:本命/日柱/天干，八字:本命/月柱/地支，八字:大运/3/天干，八字:流年/2026/地支，八字:流月/2026/子。“典籍”写资料里给出的名称，例如 穷通宝鉴/七月丙火。`,
};

export async function reportPrompt(system, { doc, luck, target, horoscopeAt, monthsOf, sources }) {
  const facts = system === 'ziwei' ? await ziweiFacts(doc, target, horoscopeAt, monthsOf) : baziFacts(doc, luck, target);
  const books = system === 'bazi' ? Object.entries(monthPassages(sources, doc)) : [];
  const gender = { male: '男命', female: '女命' }[doc.input.gender] ?? '性别未知';
  return `你是熟悉传统命理的分析者。请只根据下面的排盘资料，用简体中文写一份完整的分析报告，正文三千到四千字，Markdown 格式。

${rules[system]}

写法：
- “总体判断”用一段话直接说出这个盘最重要的特点、最大的长处和最大的问题。
- 每个判断先说盘面事实，再说传统取法，最后说结论和适用条件。好的坏的都写透，直接说，不奉承，不恐吓。
- 盘面事实必须和资料完全一致。资料没有的星曜、四化或关系不要写。本命、${system === 'ziwei' ? '大限' : '大运'}、流年、流月各说各的，不能混淆。
- 用“倾向”“较容易”这类有条件的说法。不编造经历，不断寿命，不诊断疾病，不给投资建议，不写概率。
- 正文只用命理术语和日常语言，不出现“紫微:流年/2026”这种指向写法。「」只用来引古书原文。

正文写完后另起一行，只写 ${divider}，再写一个 JSON 数组，不加代码框，十到十六项，每项格式：
{"判断":"正文里的一整句，逐字相同，不含星号","命盘":["指向"],"典籍":[]}
每项的“命盘”写一到四个指向，都要能在资料里找到。

今天是 ${target.date}。这是${gender}。

排盘资料：
${facts}
${books.map(([ref, text]) => `\n典籍原文，名称 ${ref}：\n${text}`).join('\n')}`;
}

// The answer is the report, a divider line, then the evidence list.
export function readAnswer(answer) {
  const [text, list = ''] = answer.split(divider);
  let evidence = [];
  try {
    evidence = JSON.parse(list.slice(list.indexOf('['), list.lastIndexOf(']') + 1));
  } catch { /* A cut-off list leaves a readable report without the extra links. */ }
  const strings = value => Array.isArray(value) && value.every(item => typeof item === 'string');
  return { text: text.trim(), evidence: evidence.filter(item => typeof item?.判断 === 'string' && item.判断.trim() && strings(item.命盘) && strings(item.典籍)) };
}

// Quoted passages that are not in the texts Claude was given.
export function unknownQuotes(text, prompt) {
  const plain = value => value.replace(/[\s*]/g, '');
  const given = plain(prompt.slice(prompt.indexOf('\n典籍原文，')));
  return [...text.matchAll(/「([^」]{4,})」/g)].map(m => m[1]).filter(quote => !given.includes(plain(quote)));
}

const failures = {
  not_granted: '没有得到使用 Claude 的许可。刷新页面后可以重新允许。',
  sampling_disabled: '这个账号目前不能在网页里使用 Claude。',
  rate_limited: '用量已到上限或请求太频繁，请过一会儿再试。',
  session_expired: '登录已过期，请重新登录 claude.ai 后再试。',
  refused: 'Claude 没有接受这次请求。',
};

export async function writeReport(sample, prompt, { signal, onText }) {
  let result;
  try {
    result = await sample(prompt, { model, modelTier: 'complex', effort: 'high', cache: false, signal,
      onText: ({ text }) => onText(text.split(divider)[0]) });
  } catch (error) {
    if (error.code === 'cancelled') throw new Error('已停止，这次的内容没有保存。');
    throw new Error(failures[error.code] ?? '生成中断，请重试。');
  }
  const report = readAnswer(result.text);
  if (result.truncated && !result.text.includes(divider)) throw new Error('报告没有写完就到了长度上限，请重试。');
  const quotes = unknownQuotes(report.text, prompt);
  return { ...report, quotes, exact: result.modelApplied === model };
}
