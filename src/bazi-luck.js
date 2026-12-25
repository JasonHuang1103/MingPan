const { LunarUtil, Solar } = require('lunar-typescript');

const { BEIJING_OFFSET_MS, birthInBeijingTime, generateBaziChart } = require('./bazi');
const { localFieldsAt, resolveCivilInstant } = require('./time');

const DECADES = 10;
const STEMS = '甲乙丙丁戊己庚辛壬癸';
const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
const PILLAR_LABELS = { year: '年柱', month: '月柱', day: '日柱', hour: '时柱' };
// The twelve month-opening terms, in order from 寅月. The library keys the ones after 大雪 in pinyin.
const MONTH_TERMS = ['立春', '惊蛰', '清明', '立夏', '芒种', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', 'XIAO_HAN'];
const TERM_LABELS = { XIAO_HAN: '小寒' };

// Rule sources: docs/references/bazi/规则表.md
const PAIRS = {
  stem: { 五合: '甲己 乙庚 丙辛 丁壬 戊癸', 相冲: '甲庚 乙辛 丙壬 丁癸' },
  branch: {
    六合: '子丑 寅亥 卯戌 辰酉 巳申 午未',
    六冲: '子午 丑未 寅申 卯酉 辰戌 巳亥',
    六害: '子未 丑午 寅巳 卯辰 申亥 酉戌',
    相刑: '子卯 寅巳 巳申 寅申 丑戌 戌未 丑未 辰辰 午午 酉酉 亥亥',
    半合: '申子 子辰 亥卯 卯未 寅午 午戌 巳酉 酉丑',
  },
};
const TRIOS = { 三合: '申子辰 亥卯未 寅午戌 巳酉丑', 三会: '寅卯辰 巳午未 申酉戌 亥子丑', 三刑: '寅巳申 丑戌未' };

function pairTypes(part, left, right) {
  return Object.entries(PAIRS[part])
    .filter(([, pairs]) => pairs.split(' ').some((pair) => pair === left + right || pair === right + left))
    .map(([type]) => type);
}

function relations(combined, natal) {
  const [stem, branch] = combined;
  const found = [];
  for (const [key, label] of Object.entries(PILLAR_LABELS)) {
    const pillar = natal[key];
    for (const type of pairTypes('stem', stem, pillar.stem)) {
      found.push({ type, characters: stem + pillar.stem, with: [`八字:本命/${label}/天干`] });
    }
    for (const type of pairTypes('branch', branch, pillar.branch)) {
      found.push({ type, characters: branch + pillar.branch, with: [`八字:本命/${label}/地支`] });
    }
  }
  for (const [type, trios] of Object.entries(TRIOS)) {
    for (const trio of trios.split(' ').filter((item) => item.includes(branch))) {
      const others = [...trio].filter((item) => item !== branch);
      const holders = others.map((item) => Object.keys(PILLAR_LABELS).filter((key) => natal[key].branch === item));
      if (holders.every((keys) => keys.length)) {
        found.push({ type, characters: trio, with: holders.flat().map((key) => `八字:本命/${PILLAR_LABELS[key]}/地支`) });
      }
    }
  }
  return found;
}

function describePillar(combined, natal) {
  const [stem, branch] = combined;
  const dayStem = natal.day.stem;
  const hidden = LunarUtil.ZHI_HIDE_GAN[branch];
  const direction = STEMS.indexOf(dayStem) % 2 === 0 ? 1 : -1;
  const stage = LunarUtil.CHANG_SHENG_OFFSET[dayStem] + direction * BRANCHES.indexOf(branch);
  return {
    combined,
    stem,
    branch,
    hidden_stems: hidden,
    five_elements: LunarUtil.WU_XING_GAN[stem] + LunarUtil.WU_XING_ZHI[branch],
    na_yin: LunarUtil.NAYIN[combined],
    stem_ten_god: LunarUtil.SHI_SHEN[dayStem + stem],
    branch_ten_gods: hidden.map((item) => LunarUtil.SHI_SHEN[dayStem + item]),
    chang_sheng: LunarUtil.CHANG_SHENG[(stage + 12) % 12],
    xun: LunarUtil.getXun(combined),
    xun_kong: LunarUtil.getXunKong(combined),
    relations: relations(combined, natal),
  };
}

function solarToMs(solar) {
  return Date.UTC(solar.getYear(), solar.getMonth() - 1, solar.getDay(),
    solar.getHour(), solar.getMinute(), solar.getSecond()) - BEIJING_OFFSET_MS;
}

function endpoint(ms, timeZone) {
  const local = localFieldsAt(timeZone, new Date(ms));
  const pad = (value, length = 2) => String(value).padStart(length, '0');
  return {
    date: `${pad(local.year, 4)}-${pad(local.month)}-${pad(local.day)}`,
    time: `${pad(local.hour)}:${pad(local.minute)}`,
    time_zone: timeZone,
    utc: new Date(ms).toISOString(),
  };
}

function yearTerms(year) {
  const table = Solar.fromYmd(year, 6, 15).getLunar().getJieQiTable();
  return MONTH_TERMS.map((name) => ({ name: TERM_LABELS[name] || name, ms: solarToMs(table[name]) }));
}

function yearPillar(year) {
  const index = ((year - 4) % 60 + 60) % 60;
  return LunarUtil.JIA_ZI[index];
}

// 五虎遁: the 寅 month's stem follows from the year stem.
function monthPillar(year, index) {
  const first = (STEMS.indexOf(yearPillar(year)[0]) % 5) * 2 + 2;
  return STEMS[(first + index) % 10] + BRANCHES[(index + 2) % 12];
}

function generateBaziLuck(input) {
  if (!['male', 'female'].includes(input.gender)) throw new Error('--gender must be male or female');
  if (input.date < '1582-10-15') throw new Error('Bazi luck cycles require --date 1582-10-15 or later');

  const chart = generateBaziChart(input);
  const natal = chart.bazi.pillars;
  const birthMs = Date.parse(resolveCivilInstant(input).utc);
  const yun = birthInBeijingTime(input).getEightChar().getYun(input.gender === 'male' ? 1 : 0, 2);
  const forward = yun.isForward();
  const startSolar = yun.getStartSolar();
  const period = (start, end) => ({
    start: endpoint(start, input.timeZone), end: endpoint(end, input.timeZone), interval: '[start,end)',
  });

  const boundaries = Array.from({ length: DECADES + 1 }, (_, index) => solarToMs(startSolar.nextYear(index * 10)));
  const monthIndex = LunarUtil.JIA_ZI.indexOf(natal.month.combined);
  const decades = boundaries.slice(1).map((end, index) => {
    const step = (index + 1) * (forward ? 1 : -1);
    return {
      ref: `八字:大运/${index + 1}`,
      index: index + 1,
      valid: period(boundaries[index], end),
      ...describePillar(LunarUtil.JIA_ZI[(monthIndex + step + 60) % 60], natal),
    };
  });
  const last = boundaries[DECADES];
  // Zero means the time before the first luck cycle starts.
  const decadesDuring = (start, end) => [birthMs, ...boundaries.slice(0, -1)]
    .map((from, index) => ({ from, to: boundaries[index], index }))
    .filter(({ from, to }) => from < end && to > start)
    .map(({ index }) => index);

  const years = [];
  let year = Number(input.date.slice(0, 4)) - 1;
  while (yearTerms(year + 1)[0].ms <= birthMs) year += 1;
  const birthYear = year;
  for (let terms = yearTerms(year), next; terms[0].ms < last; year += 1, terms = next) {
    next = yearTerms(year + 1);
    const starts = [...terms, next[0]];
    const clip = (start, end) => [Math.max(start, birthMs), Math.min(end, last)];
    const yearSpan = clip(terms[0].ms, next[0].ms);
    const months = [];
    terms.forEach((term, index) => {
      const [start, end] = clip(term.ms, starts[index + 1].ms);
      if (start >= end) return;
      const combined = monthPillar(year, index);
      months.push({
        ref: `八字:流月/${year}/${combined[1]}`,
        opening_term: term.name,
        decade_indexes: decadesDuring(start, end),
        valid: period(start, end),
        ...describePillar(combined, natal),
      });
    });
    years.push({
      ref: `八字:流年/${year}`,
      year,
      nominal_age: year - birthYear + 1,
      decade_indexes: decadesDuring(...yearSpan),
      valid: period(...yearSpan),
      ...describePillar(yearPillar(year), natal),
      months,
    });
  }

  return {
    schema_version: '1.0.0',
    layer: 'bazi_luck',
    natal_ref: '../本命/八字.json',
    source: chart.source,
    input: chart.input,
    rules: {
      direction: '阳年男、阴年女顺行；阴年男、阳年女逆行',
      start: '出生时刻到顺行的下一个节或逆行的上一个节，按分钟折算：三日为一年，一日为四个月，一时辰为十日',
      year_boundary: '立春交节时刻',
      month_boundary: '十二节交节时刻',
      nominal_age: '出生所在的立春年为一岁，每逢立春加一岁',
      solar_term_time_basis: 'UTC+8 节气时刻换算为绝对时间',
      relations: '只列与本命四柱的关系；不判断合化是否成立',
    },
    start: {
      forward,
      years: yun.getStartYear(),
      months: yun.getStartMonth(),
      days: yun.getStartDay(),
      hours: yun.getStartHour(),
      at: endpoint(boundaries[0], input.timeZone),
    },
    before_start: period(birthMs, boundaries[0]),
    decades,
    years,
  };
}

module.exports = { generateBaziLuck };
