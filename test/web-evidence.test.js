const test = require('node:test');
const assert = require('node:assert/strict');
const { generateChart } = require('../src/chart');
const { generateBaziLuck } = require('../src/bazi-luck');
const { lunarMonths, readSource } = require('../src/web-reference');
const { sectionOf, ziweiMatcher, baziMatcher, luckAt, parsePointer, pointerItem, explain } = require('../web/evidence.mjs');
const { now, targetOf, ziweiPeriods, baziPeriods } = require('../web/periods.mjs');

const input = {
  date: '2000-08-16', time: '14:30', gender: 'female',
  latitude: 0, longitude: 120, timeZone: 'Asia/Taipei',
};
const at = (targetDate, targetTime = '12:00') => generateChart({ ...input, ziweiOutput: 'horoscope', targetDate, targetTime });
const natal = generateChart(input);
const doc = at('2026-07-01');
const bazi = generateChart({ ...input, system: 'bazi' });
const luck = generateBaziLuck(input);

test('headings give the system, layer and period of the text below', () => {
  const ziwei = sectionOf('紫微斗数', { layer: 'natal' });
  assert.equal(ziwei.system, 'ziwei');
  const decade = sectionOf('这十年：第三大限（虚岁 24 到 33，2025 年 1 月 29 日到 2035 年 2 月 7 日）', ziwei, 2);
  assert.deepEqual([decade.layer, decade.date], ['decadal', '2025-01-30']);
  assert.equal(sectionOf('官禄宫', decade, 3).date, '2025-01-30');
  assert.equal(sectionOf('总评', decade, 2).layer, 'natal');
  assert.equal(sectionOf('本月（农历十一月）', decade, 2).layer, 'monthly');
  assert.equal(sectionOf('当前大运：丁亥', ziwei, 2).combined, '丁亥');
  assert.equal(sectionOf('大限 24–33 岁', ziwei, 2).age, 24);
  const month = title => { const s = sectionOf(title, ziwei, 2); return [s.layer, s.month ?? s.branch ?? s.date ?? s.year]; };
  assert.deepEqual(month('流月 · 2026 年十一月'), ['monthly', '2026-11']);
  assert.deepEqual(month('流月 2025 年闰六月'), ['monthly', '2025-06-leap']);
  assert.deepEqual(month('2026 年十二月'), ['monthly', '2026-12']);
  assert.deepEqual(month('流月 · 2026 年子月'), ['monthly', '子']);
  assert.deepEqual(month('2026 年庚子月'), ['monthly', '子']);
  assert.deepEqual(month('2026 年 7 月'), ['monthly', '2026-07-15']);
  assert.deepEqual(month('2026 年（丙午年，2026 年 2 月 17 日到 2027 年 2 月 5 日）'), ['yearly', '2026-02-18']);
  assert.equal(sectionOf('癸丑大运（约 2024 年 4 月到 2034 年 4 月）', ziwei, 2).layer, 'decadal');
  assert.equal(sectionOf('大运一览', ziwei, 2).overview, true);
});

test('every natal flight is found in text and a wrong destination is marked', () => {
  const match = ziweiMatcher(natal);
  const title = p => p.name.replace(/[宮宫]?$/, '宫');
  let count = 0;
  for (const { source_palace: from, flights } of natal.ziwei_addon.transformations.palace_stem_flights) {
    for (const f of flights.filter(f => f.target_palace)) {
      const [item, ...rest] = match(`${title(from)}化${f.transformation}入${title(f.target_palace)}`);
      assert.equal(rest.length, 0);
      assert.deepEqual([item.type, item.from, item.index, item.ok], ['flight', from.index, f.target_palace.index, true]);
      const other = natal.chart.palaces.find(p => p.index !== f.target_palace.index);
      assert.equal(match(`${title(from)}化${f.transformation}入${title(other)}`)[0].ok, false);
      const [named] = match(`${title(from)}的宫干让${f.star}化${f.transformation}`).slice(-1);
      assert.deepEqual([named.from, named.index], [from.index, f.target_palace.index]);
      count++;
    }
  }
  assert.ok(count > 40);
});

test('transformations resolve to their own layer', () => {
  const natalChange = natal.chart.palaces.flatMap(p => Object.values(p.stars).flat()).find(s => s.mutagen === '忌');
  assert.equal(ziweiMatcher(natal)(`${natalChange.name}化忌`)[0].ok, true);
  assert.equal(ziweiMatcher(natal)(`生年${natalChange.name}化禄`).at(-1).ok, false);
  const change = doc.horoscope.scopes.yearly.transformations[0];
  const [item] = ziweiMatcher(doc, 'yearly')(`${change.star}化${change.transformation}`);
  assert.deepEqual([item.layer, item.index, item.ok], ['yearly', change.target_palace.index, true]);
  assert.match(explain(item, doc, {}, '2026 年').join(), /2026 年天干是丙/);
});

test('Bazi terms light the right cells and roots share the element', () => {
  const [day] = baziMatcher(bazi)('日主');
  assert.deepEqual(day.own, ['day.stem']);
  for (const [from, to] of day.lines) {
    assert.equal(from, 'day.stem');
    const [pillar, hidden] = to.split('.h');
    assert.match(bazi.bazi.pillars[pillar].hidden_stems[hidden], /[丙丁]/);
  }
  const found = luckAt(luck, { date: '2026-07-01', time: '12:00' }, 'monthly');
  assert.deepEqual(Object.keys(found), ['decadal', 'yearly', 'monthly']);
  assert.equal(found.yearly.combined, '丙午');
  const [year] = baziMatcher(bazi, 'yearly', found)('流年');
  assert.ok(year.cells.includes('yearly.stem'));
  assert.doesNotMatch(explain(year, bazi, found).join(), /undefined/);
});

test('evidence pointers resolve against the chart, and unknown ones are refused', () => {
  const star = natal.chart.palaces.find(p => p.stars.major.length);
  const name = star.name.replace(/[宮宫]?$/, '宫');
  const item = ref => { const p = parsePointer(ref); return p && pointerItem(p, p.section.system === 'bazi' ? bazi : natal); };
  assert.equal(item(`紫微:本命/${name}/${star.stars.major[0].name}`).index, star.index);
  assert.equal(item('紫微:本命/飞化/命宫/化禄').type, 'flight');
  assert.deepEqual(item('八字:本命/日柱/天干').own, ['day.stem']);
  assert.equal(item('八字:本命/日柱/藏干/丁').own.length, 1);
  assert.equal(item('紫微:本命/命宫/没有的星'), null);
  assert.equal(item('八字:本命/没有'), null);
  assert.equal(parsePointer('西洋:本命/命宫'), null);
  const context = { ziwei: natal, luck, input: natal.input };
  const third = targetOf(parsePointer('八字:大运/3').section, context);
  assert.equal(luckAt(luck, third, 'decadal').decadal.index, 3);
  const month = targetOf(parsePointer('八字:流月/2026/子').section, context);
  assert.equal(luckAt(luck, month, 'monthly').monthly.ref, '八字:流月/2026/子');
});

test('a month heading without a recognisable month gives no date instead of a wrong one', () => {
  assert.equal(targetOf({ layer: 'monthly', year: 2026 }, { luck, input: natal.input }), null);
});

test('each choice on a period strip opens the period it names', () => {
  for (const [layer, key] of [['decadal', 'decades'], ['yearly', 'years']]) {
    for (const wanted of luck[key]) {
      const time = targetOf(layer === 'decadal' ? { layer, step: wanted.index } : { layer, date: wanted.valid.start.date }, { luck, input: natal.input });
      const items = baziPeriods(luck, layer, luckAt(luck, { ...time, date: time.date }, layer));
      assert.equal(items.filter(i => i.current).length <= 1, true);
      for (const i of items.filter(i => !i.jump && i.current)) assert.ok(luckAt(luck, i.target, layer)[layer]);
    }
  }
  for (const date of ['2000-09-01', '2004-07-01', '2026-07-01', '2118-07-01']) {
    const chart = at(date);
    for (const layer of ['decadal', 'yearly']) {
      const items = ziweiPeriods(chart, layer, { date, time: '12:00' });
      const current = items.filter(i => i.current);
      assert.equal(current.length, layer === 'decadal' && date < '2005' ? 0 : 1, date + layer);
      for (const i of items.filter((item, n) => n % 4 === 0)) {
        const next = at(i.target.date);
        if (!i.jump) assert.equal(ziweiPeriods(next, layer, i.target).find(x => x.current).label, i.label);
      }
    }
  }
  const months = ziweiPeriods(at('2025-08-10'), 'monthly', { date: '2025-08-10', time: '12:00' }, lunarMonths(2025));
  assert.equal(months.filter(m => !m.jump).length, 13);
  assert.equal(months.find(m => m.current).label, '闰六月');
});

test('local sources are read one heading at a time and never outside the references', async () => {
  assert.match((await readSource('规则表/地支六合')).text, /子丑/);
  for (const ref of ['../../../package/x', '规则表', '规则表/没有这条', null, 3]) {
    await assert.rejects(readSource(ref), /找不到/);
  }
});

test('charts of people born long ago open at a time their luck cycles still cover', () => {
  for (const year of [1844, 1889, 1913]) {
    const birth = { date: `${year}-01-05`, time: '10:00', gender: 'male', latitude: 0, longitude: 120, timeZone: 'Asia/Taipei' };
    const old = generateBaziLuck({ ...birth, system: 'bazi' });
    assert.deepEqual(Object.keys(luckAt(old, now({ date: birth.date, time_zone: birth.timeZone }), 'monthly')), ['decadal', 'yearly', 'monthly']);
  }
});
