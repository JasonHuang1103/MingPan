const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { build } = require('../scripts/build-private-page');
const { generateChart } = require('../src/chart');
const { generateBaziLuck } = require('../src/bazi-luck');
const { lunarMonths } = require('../src/web-reference');

const birth = { date: '2000-08-16', time: '14:30', gender: 'female', latitude: 0, longitude: 120, timeZone: 'Asia/Taipei' };
const plain = value => JSON.parse(JSON.stringify(value));

test('the private page answers like the local server, without one', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'page-'));
  t.after(() => fs.rm(dir, { recursive: true }));
  const output = path.join(dir, 'output'), site = path.join(dir, 'site');
  const natal = generateChart({ ...birth, system: 'bazi' });
  await fs.mkdir(path.join(output, '示例', '本命'), { recursive: true });
  await fs.mkdir(path.join(output, '示例', '分析'));
  await fs.writeFile(path.join(output, '示例', '本命', '八字.json'), JSON.stringify(natal));
  await fs.writeFile(path.join(output, '示例', '分析', '本命分析-2026-01-01.md'), '示例报告');
  await fs.writeFile(path.join(output, '示例', '分析', '本命分析-2026-01-01.依据.json'),
    JSON.stringify([{ 判断: '示例报告', 命盘: [], 典籍: ['规则表/地支六合', '没有/这条'] }]));
  await fs.writeFile(path.join(output, '示例', '私人笔记.md'), '不该发布');
  await build(output, site);
  await build(output, site); // Rebuilding replaces the last build.
  assert.deepEqual((await fs.readdir(path.join(site, 'data'))).sort(), ['library.json', 'p0.json', 'sources.json']);

  const fetch = async name => new Response(await fs.readFile(path.join(site, name)).catch(() => null),
    { status: await fs.stat(path.join(site, name)).then(() => 200, () => 404) });
  const context = vm.createContext({ window: { fetch }, Response, Intl });
  vm.runInContext(await fs.readFile(path.join(site, 'engine.js'), 'utf8'), context);
  const post = async (url, data = {}) => {
    const response = await context.window.fetch(url, { method: 'POST', body: JSON.stringify(data) });
    return { ok: response.ok, data: await response.json() };
  };

  const horoscope = { ...birth, system: 'ziwei', targetDate: '2026-01-01', targetTime: '12:00' };
  const expected = plain(generateChart({ ...horoscope, ziweiOutput: 'horoscope' }));
  const { data: chart } = await post('/api/chart', horoscope);
  for (const key of ['time_correction', 'chart', 'ziwei_addon', 'horoscope']) assert.deepEqual(chart[key], expected[key], key);
  assert.deepEqual((await post('/api/luck', birth)).data, plain(generateBaziLuck({ ...birth, system: 'bazi' })));
  assert.deepEqual((await post('/api/months', { year: 2025 })).data, lunarMonths(2025));
  assert.equal((await post('/api/library')).data[0].name, '示例');
  assert.equal((await post('/api/profile', { name: '示例' })).data.reports[0].text, '示例报告');
  assert.ok((await post('/api/source', { ref: '规则表/地支六合' })).data.text);
  assert.deepEqual(await post('/api/source', { ref: '没有/这条' }), { ok: false, data: { error: '依据资料里找不到这一条。' } });
  assert.deepEqual(await post('/api/chart', { ...birth, date: 'x' }),
    { ok: false, data: { error: '请检查日期和时间，格式为 YYYY-MM-DD 和 HH:mm。' } });
});

test('the build never replaces a folder it did not write', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'page-'));
  t.after(() => fs.rm(dir, { recursive: true }));
  await fs.writeFile(path.join(dir, '笔记.md'), 'keep');
  await assert.rejects(build(path.join(dir, 'none'), dir), /已有其他文件/);
  assert.equal(await fs.readFile(path.join(dir, '笔记.md'), 'utf8'), 'keep');
});
