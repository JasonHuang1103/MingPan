const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { LunarUtil, Solar } = require('lunar-typescript');

const { generateBaziChart } = require('../src/bazi');
const { generateBaziLuck } = require('../src/bazi-luck');
const { parseBirthInput } = require('../src/chart');

const taipei = { date: '2000-08-16', time: '02:30', timeZone: 'Asia/Taipei', latitude: 25.033, longitude: 121.5654 };
const newYork = { date: '2000-02-04', time: '10:00', timeZone: 'America/New_York', latitude: 40.7, longitude: -74, gender: 'male' };
const male = generateBaziLuck({ ...taipei, gender: 'male' });
const female = generateBaziLuck({ ...taipei, gender: 'female' });
const abroad = generateBaziLuck(newYork);
const months = (luck) => luck.years.flatMap((year) => year.months);

// Low-precision apparent solar longitude, Meeus, Astronomical Algorithms, ch. 25. Independent of the library.
function solarLongitude(utc) {
  const t = (Date.parse(utc) / 86400000 + 2440587.5 - 2451545) / 36525;
  const rad = Math.PI / 180;
  const m = (357.52911 + 35999.05029 * t - 0.0001537 * t * t) * rad;
  const center = (1.914602 - 0.004817 * t) * Math.sin(m) + (0.019993 - 0.000101 * t) * Math.sin(2 * m) + 0.000289 * Math.sin(3 * m);
  const apparent = 280.46646 + 36000.76983 * t + 0.0003032 * t * t + center - 0.00569
    - 0.00478 * Math.sin((125.04 - 1934.136 * t) * rad);
  return ((apparent % 360) + 360) % 360;
}

test('month boundaries match an independent solar-longitude calculation', () => {
  for (const luck of [male, abroad]) {
    for (const month of months(luck).slice(1)) {
      const expected = (315 + 30 * '寅卯辰巳午未申酉戌亥子丑'.indexOf(month.branch)) % 360;
      const difference = Math.abs(((solarLongitude(month.valid.start.utc) - expected + 540) % 360) - 180);
      assert.ok(difference < 0.02, `${month.ref} is ${difference} degrees off`);
    }
  }
});

// Purple Mountain Observatory times, as reported by Chinese news media.
test('year boundaries match published Beginning of Spring times', () => {
  const start = (year) => male.years.find((item) => item.year === year).valid.start;
  assert.deepEqual([start(2017).date, start(2017).time], ['2017-02-03', '23:34']);
  assert.deepEqual([start(2026).date, start(2026).time], ['2026-02-04', '04:02']);
});

test('start age converts the exact distance to the solar term, forward and backward', () => {
  const birth = Date.parse('2000-08-15T18:30:00Z');
  for (const [luck, forward, term] of [[male, true, '白露'], [female, false, '立秋']]) {
    assert.equal(luck.start.forward, forward);
    const solar = Solar.fromYmd(2000, 8, 16).getLunar().getJieQiTable()[term];
    const termMs = Date.parse(`${solar.toYmdHms().replace(' ', 'T')}+08:00`);
    const minutes = Math.floor(Math.abs(termMs - birth) / 60000);
    const { years, months: m, days, hours } = luck.start;
    assert.ok(Math.abs(years * 4320 + m * 360 + days * 12 + hours / 2 - minutes) <= 1);
  }
  assert.deepEqual(male.decades.slice(0, 3).map((item) => item.combined), ['乙酉', '丙戌', '丁亥']);
  assert.deepEqual(female.decades.slice(0, 3).map((item) => item.combined), ['癸未', '壬午', '辛巳']);
});

test('periods are contiguous from birth and agree with the library at every midpoint', () => {
  for (const luck of [male, female, abroad]) {
    assert.equal(luck.decades.length, 10);
    assert.equal(luck.before_start.end.utc, luck.decades[0].valid.start.utc);
    for (const list of [luck.decades, luck.years, months(luck)]) {
      list.slice(1).forEach((item, index) => assert.equal(item.valid.start.utc, list[index].valid.end.utc));
      assert.equal(new Set(list.map((item) => item.ref)).size, list.length);
    }
    assert.equal(months(luck)[0].valid.start.utc, luck.before_start.start.utc);
    assert.equal(months(luck).at(-1).valid.end.utc, luck.decades.at(-1).valid.end.utc);
    for (const year of luck.years) {
      for (const month of year.months) {
        const middle = (Date.parse(month.valid.start.utc) + Date.parse(month.valid.end.utc)) / 2;
        const [y, mo, d, h, mi] = new Date(middle + 8 * 3600000).toISOString().match(/\d+/g).map(Number);
        const lunar = Solar.fromYmdHms(y, mo, d, h, mi, 0).getLunar();
        assert.equal(month.combined, lunar.getMonthInGanZhiExact());
        assert.equal(year.combined, lunar.getYearInGanZhiExact());
      }
    }
  }
});

test('a year and month spanning a luck change name both decades', () => {
  const year = male.years.find((item) => item.year === 2018);
  assert.deepEqual(year.decade_indexes, [1, 2]);
  assert.deepEqual(year.months.find((item) => item.branch === '寅').decade_indexes, [1, 2]);
  assert.deepEqual(year.months.find((item) => item.branch === '卯').decade_indexes, [2]);
  assert.deepEqual(male.years[0].decade_indexes, [0]);
});

test('derived pillar facts match the natal engine for every day stem', () => {
  const fields = ['hidden_stems', 'five_elements', 'na_yin', 'stem_ten_god', 'branch_ten_gods', 'chang_sheng', 'xun', 'xun_kong'];
  const seen = new Set();
  for (let day = 1; day <= 10; day += 1) {
    const input = { ...taipei, date: `2000-08-${String(day + 9).padStart(2, '0')}`, time: '12:30', gender: 'male' };
    const { pillars } = generateBaziChart(input).bazi;
    const luck = generateBaziLuck(input);
    seen.add(pillars.day.stem);
    for (const [pillar, item] of [[pillars.year, luck.years[0]], [pillars.month, luck.years[0].months[0]]]) {
      assert.equal(item.combined, pillar.combined);
      for (const field of fields) assert.deepEqual(item[field], pillar[field]);
    }
  }
  assert.equal(seen.size, 10);
});

test('relations name the natal characters involved', () => {
  // Natal pillars: 庚辰 甲申 丙辰 己丑.
  const find = (year) => male.years.find((item) => item.year === year).relations;
  const has = (list, type, characters, ref) => list.some((item) =>
    item.type === type && item.characters === characters && item.with.includes(ref));
  assert.ok(has(find(2008), '三合', '申子辰', '八字:本命/月柱/地支'));
  assert.ok(has(find(2008), '六合', '子丑', '八字:本命/时柱/地支'));
  assert.ok(has(find(2010), '六冲', '寅申', '八字:本命/月柱/地支'));
  assert.ok(has(find(2011), '五合', '辛丙', '八字:本命/日柱/天干'));
  assert.ok(has(find(2014), '相冲', '甲庚', '八字:本命/年柱/天干'));
  assert.ok(!find(2010).some((item) => item.type === '三刑'));
});

test('an overseas birth after the solar term gets the new year and month pillars', () => {
  // 立春 2000 was 20:40 in Beijing, 07:40 in New York.
  const pillars = (time) => Object.values(generateBaziChart({ ...newYork, time }).bazi.pillars).map((item) => item.combined);
  assert.deepEqual(pillars('10:00').slice(0, 2), ['庚辰', '戊寅']);
  assert.deepEqual(pillars('07:30').slice(0, 2), ['己卯', '丁丑']);
  assert.equal(abroad.years[0].year, 2000);
  assert.ok(LunarUtil.JIA_ZI.includes(pillars('10:00')[3]));
});

test('luck cycles require gender', () => {
  assert.throws(() => generateBaziLuck(taipei), /gender/);
  assert.throws(() => parseBirthInput(['--system', 'bazi', '--name', '甲', '--date', '2000-08-16', '--time', '02:30',
    '--latitude', '25', '--longitude', '121', '--time-zone', 'Asia/Taipei']), /requires --gender/);
});

test('the named export keeps an existing natal chart and never overwrites', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'bazi-luck-'));
  const run = (time = '02:30') => spawnSync(process.execPath, [path.resolve(__dirname, '../bin/ziwei-json.js'),
    '--system', 'bazi', '--name', '测试', '--gender', 'male', '--date', '2000-08-16', '--time', time,
    '--latitude', '25.033', '--longitude', '121.5654', '--time-zone', 'Asia/Taipei'], { cwd: parent, encoding: 'utf8' });
  const natal = path.join(parent, 'output/测试/本命/八字.json');
  const luck = path.join(parent, 'output/测试/八字/运限.json');
  try {
    let result = run();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).natal, 'created');
    assert.equal(JSON.parse(fs.readFileSync(luck, 'utf8')).decades.length, 10);

    result = run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /refusing to overwrite/);

    fs.rmSync(luck);
    const before = fs.readFileSync(natal, 'utf8');
    result = run('14:30');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /does not match/);
    assert.equal(fs.existsSync(luck), false);

    assert.equal(JSON.parse(run().stdout).natal, 'unchanged');
    assert.equal(fs.readFileSync(natal, 'utf8'), before);
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});
