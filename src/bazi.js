const { Solar } = require('lunar-typescript');

const { correctBirthTime, resolveCivilInstant } = require('./time');

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

function toParts(date, time) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);

  return { year, month, day, hour, minute };
}

function normalizePillar(eightChar, prefix) {
  const get = (suffix) => eightChar[`${prefix}${suffix}`]();

  return {
    combined: get(''),
    stem: get('Gan'),
    branch: get('Zhi'),
    hidden_stems: get('HideGan'),
    five_elements: get('WuXing'),
    na_yin: get('NaYin'),
    stem_ten_god: get('ShiShenGan'),
    branch_ten_gods: get('ShiShenZhi'),
    chang_sheng: get('DiShi'),
    xun: get('Xun'),
    xun_kong: get('XunKong'),
  };
}

function auxiliary(eightChar, name, naYinName) {
  return {
    value: eightChar[name](),
    na_yin: eightChar[naYinName](),
  };
}

function toLunar(date, time) {
  const { year, month, day, hour, minute } = toParts(date, time);
  return Solar.fromYmdHms(year, month, day, hour, minute, 0).getLunar();
}

// The library's solar-term table is in UTC+8, so the birth instant must be too.
function birthInBeijingTime(input) {
  const { utc } = resolveCivilInstant(input);
  const iso = new Date(Date.parse(utc) + BEIJING_OFFSET_MS).toISOString();
  return toLunar(iso.slice(0, 10), iso.slice(11, 16));
}

// Year and month pillars follow the true instant; day and hour follow apparent solar time.
function birthEightChar(input, correction) {
  const lunar = toLunar(correction.apparentDate, correction.apparentTime);
  const instant = birthInBeijingTime(input);
  for (const name of ['getYearGanIndexExact', 'getYearZhiIndexExact', 'getMonthGanIndexExact', 'getMonthZhiIndexExact',
    'getYearGanExact', 'getYearZhiExact', 'getMonthGanExact', 'getMonthZhiExact']) {
    const value = instant[name]();
    lunar[name] = () => value;
  }
  return lunar.getEightChar();
}

function generateBaziChart(input) {
  const correction = correctBirthTime(input);
  const eightChar = birthEightChar(input, correction);

  return {
    schema_version: '1.0.0',
    source: {
      package: 'lunar-typescript',
      version: '1.8.6',
      day_boundary_sect: eightChar.getSect(),
    },
    input: {
      date: input.date,
      time: input.time,
      latitude: input.latitude,
      longitude: input.longitude,
      time_zone: input.timeZone,
      ...(input.gender ? { gender: input.gender } : {}),
    },
    time_correction: {
      utc_offset_minutes: correction.offsetMinutes,
      equation_of_time_minutes: correction.equationOfTimeMinutes,
      longitude_correction_minutes: correction.longitudeCorrectionMinutes,
      total_correction_minutes: correction.totalCorrectionMinutes,
      apparent_solar_date: correction.apparentDate,
      apparent_solar_time: correction.apparentTime,
      chinese_hour_index: correction.timeIndex,
    },
    bazi: {
      pillars: {
        year: normalizePillar(eightChar, 'getYear'),
        month: normalizePillar(eightChar, 'getMonth'),
        day: normalizePillar(eightChar, 'getDay'),
        hour: normalizePillar(eightChar, 'getTime'),
      },
      auxiliary: {
        tai_yuan: auxiliary(eightChar, 'getTaiYuan', 'getTaiYuanNaYin'),
        tai_xi: auxiliary(eightChar, 'getTaiXi', 'getTaiXiNaYin'),
        ming_gong: auxiliary(eightChar, 'getMingGong', 'getMingGongNaYin'),
        shen_gong: auxiliary(eightChar, 'getShenGong', 'getShenGongNaYin'),
      },
    },
  };
}

module.exports = {
  BEIJING_OFFSET_MS,
  birthInBeijingTime,
  generateBaziChart,
};
