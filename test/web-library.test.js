const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { generateChart } = require('../src/chart');
const { listProfiles, readProfile } = require('../src/web-library');

const birth = {
  date: '2000-08-16', time: '14:30', gender: 'female',
  latitude: 0, longitude: 120, timeZone: 'Asia/Taipei',
};
const ziwei = JSON.stringify(generateChart({ ...birth, system: 'ziwei' }));
const bazi = JSON.stringify(generateChart({ ...birth, system: 'bazi' }));

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'web-library-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'output');
  async function write(name, text, mtime = 1000) {
    const file = path.join(root, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
    await fs.utimes(file, mtime, mtime);
  }
  return { root, write };
}

test('library finds natal charts and orders profiles and reports independently', async t => {
  const { root, write } = await fixture(t);
  assert.deepEqual(await listProfiles(root), []);
  await write('A/本命/八字.json', bazi, 2000);
  await write('A/流年/2026.json', '{}', 4000);
  await write('乙/本命/紫微.json', ziwei);
  await write('乙/本命/八字.json', bazi);
  await write('乙/分析/本命-2026-10-12.md', '# 本命');
  await write('乙/分析/专题-2025-10-12.markdown', '专题', 2000);
  await write('乙/分析/补充-2025-10-12.txt', '补充');
  await write('乙/分析/.草稿.md', '草稿', 4000);
  await write('乙/分析/其他.html', '其他', 4000);
  await write('C/本命/紫微.json', ziwei, 3000);
  await write('D/分析/其他.md', '其他', 4000);
  const profiles = await listProfiles(root);
  assert.deepEqual(profiles.map(p => p.name), ['C', '乙', 'A']);
  assert.deepEqual(profiles.map(p => p.systems), [['ziwei'], ['ziwei', 'bazi'], ['bazi']]);
  assert.deepEqual(profiles[1].reports, ['本命-2026-10-12.md', '专题-2025-10-12.markdown', '补充-2025-10-12.txt']);
  const { charts, reports } = await readProfile(root, '乙');
  assert.deepEqual(charts, { ziwei: JSON.parse(ziwei), bazi: JSON.parse(bazi) });
  assert.deepEqual(reports.map(r => r.name), profiles[1].reports);
  assert.deepEqual(reports.map(r => r.text), ['# 本命', '专题', '补充']);
  assert.deepEqual(await listProfiles(root), profiles);
  await write('乙/分析/本命-2026-10-12.md', '# 本命修订');
  assert.notEqual((await listProfiles(root))[1].version, profiles[1].version);
  await write('案例-某人/本命/八字.json', bazi, 9000);
  assert.equal((await listProfiles(root)).at(-1).name, '案例-某人');
});

test('library skips damaged charts and fails cleanly without any readable chart', async t => {
  const { root, write } = await fixture(t);
  await write('A/本命/紫微.json', '{');
  await write('A/本命/八字.json', bazi);
  assert.deepEqual((await readProfile(root, 'A')).charts, { bazi: JSON.parse(bazi) });
  await write('A/本命/八字.json', ziwei);
  await assert.rejects(readProfile(root, 'A'), error => !error.message.includes(root));
});

test('library rejects traversal, hidden profiles and symlinks at each level', async t => {
  const { root, write } = await fixture(t);
  await write('../generated/本命/紫微.json', ziwei);
  await write('../generated/分析/其他.md', '其他');
  await write('.hidden/本命/紫微.json', ziwei);
  await write('A/本命/八字.json', bazi);
  await write('B/本命/八字.json', bazi);
  await fs.mkdir(path.join(root, 'C'));
  await fs.mkdir(path.join(root, 'A/分析'));
  const outside = path.join(root, '../generated');
  await fs.symlink(outside, path.join(root, 'D'));
  await fs.symlink(path.join(outside, '本命'), path.join(root, 'C/本命'));
  await fs.symlink(path.join(outside, '分析'), path.join(root, 'B/分析'));
  await fs.symlink(path.join(outside, '本命/紫微.json'), path.join(root, 'A/本命/紫微.json'));
  await fs.symlink(path.join(outside, '分析/其他.md'), path.join(root, 'A/分析/其他.md'));
  const link = path.join(root, '../link');
  await fs.symlink(root, link);
  assert.deepEqual(await listProfiles(link), []);
  await assert.rejects(readProfile(link, 'A'));
  for (const name of ['../generated', 'B/../A', '.hidden', 'C', 'D', outside, null]) {
    await assert.rejects(readProfile(root, name));
  }
  assert.deepEqual((await listProfiles(root)).map(p => p.name), ['A', 'B']);
  for (const name of ['A', 'B']) {
    assert.deepEqual(await readProfile(root, name), { charts: { bazi: JSON.parse(bazi) }, reports: [] });
  }
});

test('evidence files travel with their report and a damaged one keeps the report readable', async t => {
  const { root, write } = await fixture(t);
  const entry = { 判断: '命宫稳。', 命盘: ['紫微:本命/命宫'], 典籍: [] };
  await write('甲/本命/紫微.json', ziwei);
  await write('甲/分析/本命-2026-10-12.md', '命宫稳。');
  const [before] = await listProfiles(root);
  assert.deepEqual((await readProfile(root, '甲')).reports, [{ name: '本命-2026-10-12.md', text: '命宫稳。' }]);
  await write('甲/分析/本命-2026-10-12.依据.json', JSON.stringify([entry]), 2000);
  const [after] = await listProfiles(root);
  assert.notEqual(after.version, before.version);
  assert.deepEqual(after.reports, before.reports);
  assert.deepEqual((await readProfile(root, '甲')).reports[0].evidence, [entry]);
  for (const damaged of ['{', '{}', '[{"判断":"命宫稳。","命盘":"命宫","典籍":[]}]']) {
    await write('甲/分析/本命-2026-10-12.依据.json', damaged);
    assert.deepEqual((await readProfile(root, '甲')).reports[0], { name: '本命-2026-10-12.md', text: '命宫稳。', evidence: null });
  }
});
