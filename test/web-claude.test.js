const test = require('node:test');
const assert = require('node:assert/strict');
const { generateChart } = require('../src/chart');
const { generateBaziLuck } = require('../src/bazi-luck');
const { bookSections, lunarMonths } = require('../src/web-reference');
const { parsePointer, pointerItem, luckAt } = require('../web/evidence.mjs');
const { targetOf } = require('../web/periods.mjs');
const { loadReport, monthPassages, readAnswer, reportId, reportPrompt, unknownQuotes, writeReport } = require('../web/claude.mjs');

const birth = { date: '2000-08-16', time: '14:30', gender: 'female', latitude: 0, longitude: 120, timeZone: 'Asia/Taipei' };
const target = { date: '2026-12-25', time: '12:00' };
const horoscopeAt = async time => generateChart({ ...birth, system: 'ziwei', ziweiOutput: 'horoscope', targetDate: time.date, targetTime: time.time });
const ziwei = generateChart({ ...birth, system: 'ziwei' }), bazi = generateChart({ ...birth, system: 'bazi' });
const luck = generateBaziLuck({ ...birth, system: 'bazi' });
const page = { luck, target, horoscopeAt, monthsOf: async year => lunarMonths(year) };

test('the request holds the chart, every period and the matching passages, but no identity', async () => {
  const sources = await bookSections('穷通宝鉴');
  ziwei.input.name = bazi.input.name = '某人';
  const prompts = {
    ziwei: await reportPrompt('ziwei', { ...page, doc: ziwei, sources: {} }),
    bazi: await reportPrompt('bazi', { ...page, doc: bazi, sources }),
  };
  for (const text of Object.values(prompts)) {
    assert.doesNotMatch(text, /某人|2000-08-16|14:30|Asia|undefined|null|NaN|\[object/);
    assert.ok(Buffer.byteLength(text) < 262144);
  }
  assert.deepEqual(prompts.bazi.match(/(?<=典籍原文，名称 ).+(?=：)/g), ['穷通宝鉴/七月丙火']);
  const refs = text => [...text.slice(text.indexOf('\n排盘资料：')).matchAll(/^((?:紫微|八字):[^，：（]+)/gm)];
  const count = (text, start) => refs(text).filter(m => m[1].startsWith(start)).length;
  assert.deepEqual(['大限', '流年', '流月'].map(key => count(prompts.ziwei, '紫微:' + key)), [12, 10, 13]);
  assert.deepEqual(['大运', '流年', '流月'].map(key => count(prompts.bazi, '八字:' + key)), [luck.decades.length, 10, 13]);
  const current = text => text.split('\n').filter(line => line.includes('（当前）')).map(line => line.match(/^[^（，]+/)[0]);
  assert.deepEqual(current(prompts.ziwei), ['紫微:大限/26', '紫微:流年/2026', '紫微:流月/2026-11']);
  assert.deepEqual(current(prompts.bazi), ['八字:大运/3', '八字:流年/2026', '八字:流月/2026/子']);
  // Every name offered to Claude is one the page can open.
  for (const [, ref] of refs(prompts.bazi)) {
    const { section } = parsePointer(ref);
    assert.ok(pointerItem(parsePointer(ref + '/天干'), bazi, luckAt(luck, targetOf(section, { luck, input: bazi.input }), section.layer)), ref);
  }
});

test('passages follow the month and day stem', () => {
  const titles = ['三春甲木', '正二月甲木', '二月甲木', '十二月甲木', '五六月甲木', '三冬甲木', '十月甲木', '二月乙木'];
  const sources = Object.fromEntries(titles.map(title => ['穷通宝鉴/' + title, '文']));
  const found = branch => Object.keys(monthPassages(sources, { bazi: { pillars: { month: { branch }, day: { stem: '甲' } } } })).map(ref => ref.slice(5));
  assert.deepEqual(found('卯'), ['三春甲木', '正二月甲木', '二月甲木']);
  assert.deepEqual(found('未'), ['五六月甲木']);
  assert.deepEqual(found('丑'), ['十二月甲木', '三冬甲木']);
  assert.deepEqual(found('子'), ['三冬甲木']);
});

test('an answer is split into the report and usable evidence', async () => {
  const entry = { 判断: '一句话。', 命盘: ['八字:本命/日柱'], 典籍: [] };
  const list = JSON.stringify([entry, { 判断: '缺字段' }, null]);
  assert.deepEqual(readAnswer(`# 报告\n一句话。\n===依据===\n\`\`\`json\n${list}\n\`\`\``), { text: '# 报告\n一句话。', evidence: [entry] });
  assert.deepEqual(readAnswer('# 报告\n===依据===\n[{"判断":"没写'), { text: '# 报告', evidence: [] });
  assert.deepEqual(readAnswer('# 报告'), { text: '# 报告', evidence: [] });
  const prompt = '写法「不算原文的话」\n典籍原文，名称 甲：\n丙火**用壬**，\n富贵';
  assert.deepEqual(unknownQuotes('「丙火用壬，富贵」「不算原文的话」「壬」', prompt), ['不算原文的话']);
});

test('the call names the requested model, and failures are explained', async () => {
  let options;
  const answer = extra => async (prompt, given) => {
    options = given;
    given.onText({ text: '正文===依据===[' });
    return { text: '正文\n===依据===\n[]', truncated: false, ...extra };
  };
  const seen = [];
  const call = sample => writeReport(sample, '', { onText: text => seen.push(text) });
  assert.equal((await call(answer({ modelApplied: 'claude-opus-5-6' }))).exact, true);
  assert.equal((await call(answer({}))).exact, false);
  assert.deepEqual([options.model, options.effort, options.cache], ['claude-opus-5-6', 'high', false]);
  assert.deepEqual(seen, ['正文', '正文']);
  await assert.rejects(call(async (_, { onText }) => ({ text: '半', truncated: true })), /没有写完/);
  for (const [code, message] of [['rate_limited', /用量/], ['cancelled', /已停止/], ['other', /中断/]]) {
    await assert.rejects(call(async () => { throw { code }; }), message);
  }
});

test('a saved report is found by birth and system, and an unsure answer is not taken as none', async () => {
  const id = reportId(bazi.input, 'bazi');
  assert.match(id, /^[\w\-.~:@+]+$/);
  assert.notEqual(id, reportId(bazi.input, 'ziwei'));
  const db = snapshot => ({ doc: path => (assert.equal(path, 'reports/' + id), { get: async () => snapshot }) });
  assert.deepEqual(await loadReport(db({ exists: true, data: () => ({ text: '一' }) }), id), { text: '一' });
  assert.equal(await loadReport(db({ exists: false, metadata: { fromCache: false } }), id), null);
  await assert.rejects(loadReport(db({ exists: false, metadata: { fromCache: true } }), id), /没能读取/);
});
