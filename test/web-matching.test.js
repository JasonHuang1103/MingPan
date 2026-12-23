const test = require('node:test');
const assert = require('node:assert/strict');

test('a saved pair must share birth details, allowing a missing Bazi gender', async () => {
  const { sameBirth } = await import('../web/library.mjs');
  const input = { date: '2000-08-16', time: '14:30', latitude: 0, longitude: 120, time_zone: 'Asia/Taipei' };
  const chart = { ...input, gender: 'female' };
  assert.ok(sameBirth(chart, input));
  for (const key of Object.keys(chart)) assert.ok(!sameBirth(chart, { ...input, [key]: 'different' }));
});

test('match reports by topic and system, keeping ambiguous or non-natal reports selectable', async () => {
  const { classifyReport, latestReport, choicesFor } = await import('../web/library.mjs');
  const files = [
    { name: '流年-2026-11-22.md', text: '# 紫微斗數' },
    { name: '随笔.md', text: '未指明体系' },
    { name: '本命分析.md', text: '# 本命\n## 日柱\n十神' },
    { name: '本命解读.txt', text: '# 本命分析\n財帛宮与官祿宮' },
    { name: '紫微-2025-01-03.md', text: '# 旧版' },
    { name: '八字与紫微.md', text: '综合' },
  ].map(file => classifyReport(file, ['ziwei', 'bazi']));
  assert.equal(latestReport(files, 'ziwei'), files[3]);
  assert.equal(latestReport(files, 'bazi'), files[2]);
  assert.deepEqual(choicesFor(files, 'bazi'), [files[1], files[2], files[5]]);
  assert.equal(latestReport(files.slice(0, 2), 'ziwei'), undefined);
  assert.equal(classifyReport({ name: '本命.md', text: '概述' }, ['bazi']).system, 'bazi');
  assert.equal(classifyReport({ name: '八字.md', text: '# 八字' }, ['ziwei']).system, 'bazi');
  assert.equal(classifyReport({ name: '八字.md', text: '# 紫微斗数' }, ['ziwei', 'bazi']).system, null);
  assert.equal(classifyReport({ name: '本命分析.md', text: '## 命宮' }, ['ziwei', 'bazi']).system, 'ziwei');
  assert.equal(classifyReport({ name: '本命分析.md', text: '## 命宮\n日柱' }, ['ziwei', 'bazi']).system, 'bazi');
});
