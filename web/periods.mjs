import { nextDay } from './evidence.mjs';

const cycle = ['甲乙丙丁戊己庚辛壬癸', '子丑寅卯辰巳午未申酉戌亥'];
const yearName = year => cycle[0][(year % 10 + 6) % 10] + cycle[1][(year % 12 + 8) % 12];
const numerals = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];

export function now(input) {
  const date = new Date().toLocaleDateString('sv-SE', { timeZone: input.time_zone });
  // Luck cycles end about a hundred years after birth at the earliest, so older charts open in their last covered decade.
  const last = Number(input.date.slice(0, 4)) + 98 + '-07-01';
  return notBeforeBirth(date < last ? date : last, input);
}
export function notBeforeBirth(date, input) {
  return { date: date > input.date ? date : nextDay(input.date), time: '12:00' };
}

// The chart engine covers nominal ages up to 120.
const oldest = 120;
const birthYear = doc => doc.chart.calculation_lunar_date_details.year;
// Lunar New Year is always before July, so 1 July lies inside the lunar year of the same number.
const yearDay = (year, doc) => notBeforeBirth(year + '-07-01', doc.input);

// Two dates in the same period get the same name, whichever day was calculated.
export function periodId(layer, chart, found) {
  if (layer === 'natal') return '';
  if (!chart?.horoscope) return found[layer]?.ref;
  const age = chart.horoscope.scopes.age.nominal_age;
  if (layer === 'decadal') return String(decades(chart).findIndex(d => d.range[0] <= age && age <= d.range[1]));
  return layer === 'yearly' ? String(age) : age + chart.horoscope.target.lunar_date.match(/年(.+月)/)[1];
}

export function decades(doc) {
  return doc.chart.palaces.map(p => p.decadal).sort((a, b) => a.range[0] - b.range[0]);
}

// The date to calculate for a report section or evidence pointer. Returns null when it cannot be worked out.
export function targetOf(section, { ziwei, luck, input, fallback }) {
  const inside = item => item && { date: nextDay(item.valid.start.date), time: '12:00' };
  if (section.layer === 'natal') return null;
  if (section.date) return notBeforeBirth(section.date, input);
  if (section.combined) return inside(luck?.decades.find(d => d.combined === section.combined)) ?? null;
  if (section.step) return inside(luck?.decades[section.step - 1]) ?? null;
  if (section.branch) return inside(luck?.years.find(y => y.year === section.year)?.months.find(m => m.branch === section.branch)) ?? null;
  if (section.age) return ziwei ? yearDay(birthYear(ziwei) + section.age - 1, ziwei) : null;
  // A year alone does not say which month is meant.
  if (section.layer === 'monthly' && section.year) return null;
  if (section.year) return notBeforeBirth(section.year + '-07-01', input);
  return fallback ? notBeforeBirth(fallback, input) : null;
}

export function ziweiPeriods(doc, layer, target, months = []) {
  const age = doc.horoscope.scopes.age.nominal_age;
  const first = birthYear(doc), year = first + age - 1;
  const list = decades(doc);
  const at = list.findIndex(d => d.range[0] <= age && age <= d.range[1]);
  const jump = (label, y) => ({ label, target: yearDay(y, doc), jump: true });
  const from = i => first + list[i].range[0] - 1;
  if (layer === 'decadal') {
    return list.map((d, i) => ({ label: d.range.join('–') + ' 岁', note: d.heavenly_stem + d.earthly_branch, target: yearDay(from(i), doc), current: i === at }));
  }
  if (layer === 'yearly') {
    // Years before the first decade are listed as one childhood group.
    const [start, end] = at < 0 ? [1, list[0].range[0] - 1] : list[at].range;
    const items = Array.from({ length: Math.min(end, oldest) - start + 1 }, (_, i) => first + start - 1 + i)
      .map(y => ({ label: String(y), note: yearName(y), target: yearDay(y, doc), current: y === year }));
    if (at > 0) items.unshift(jump(`‹ ${list[at - 1].range.join('–')} 岁`, from(at - 1)));
    else if (at === 0 && list[0].range[0] > 1) items.unshift(jump('‹ 童年', first));
    if (at < list.length - 1) items.push(jump(`${list[at + 1].range.join('–')} 岁 ›`, from(at + 1)));
    return items;
  }
  const items = months.map((m, i) => ({ m, next: months[i + 1]?.start })).filter(({ next }) => !next || next > nextDay(doc.input.date))
    .map(({ m, next }) => ({ label: (m.leap ? '闰' : '') + numerals[m.month - 1] + '月', note: m.start.slice(5).replace('-', '.') + ' 起',
      target: notBeforeBirth(m.start, doc.input), current: m.start <= target.date && (!next || target.date < next) }));
  if (year > first) items.unshift(jump(`‹ ${year - 1}`, year - 1));
  if (age < Math.min(list.at(-1).range[1], oldest)) items.push(jump(`${year + 1} ›`, year + 1));
  return items;
}

export function baziPeriods(luck, layer, found) {
  const inside = item => ({ date: nextDay(item.valid.start.date), time: '12:00' });
  const jump = (label, item) => ({ label, target: inside(item), jump: true });
  const { decades: list, years } = luck;
  if (layer === 'decadal') {
    return list.map(d => ({ label: `${d.valid.start.date.slice(0, 4)}–${d.valid.end.date.slice(0, 4)}`, note: d.combined, target: inside(d), current: d === found.decadal }));
  }
  if (layer === 'yearly') {
    const step = found.decadal?.index ?? 0;
    // A year in which two luck cycles meet is listed under the cycle that is in force when the year starts.
    const items = years.filter(y => y.decade_indexes[0] === step || y === found.yearly)
      .map(y => ({ label: String(y.year), note: y.combined, target: inside(y), current: y === found.yearly }));
    if (step > 1) items.unshift(jump(`‹ ${list[step - 2].combined}运`, list[step - 2]));
    if (step === 1) items.unshift(jump('‹ 起运前', years[0]));
    if (step < list.length) items.push(jump(`${list[step].combined}运 ›`, list[step]));
    return items;
  }
  const i = years.indexOf(found.yearly);
  if (i < 0) return [];
  const items = years[i].months.map(m => ({ label: m.branch + '月', note: m.combined, target: inside(m), current: m === found.monthly }));
  if (i > 0) items.unshift(jump(`‹ ${years[i - 1].year}`, years[i - 1]));
  if (i < years.length - 1) items.push(jump(`${years[i + 1].year} ›`, years[i + 1]));
  return items;
}
