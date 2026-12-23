const test = require('node:test');
const assert = require('node:assert/strict');
const { generateChart } = require('../src/chart');
const { generateReport, listModels } = require('../web/model.mjs');

const input = {
  date: '2000-08-16', time: '14:30', latitude: 0, longitude: 120,
  timeZone: 'Asia/Taipei', gender: 'female',
};
const local = { name: 'example:8b', size: 1_234_567 };
const api = 'http://127.0.0.1:11434/api/';

test('only installed local chat models can receive a report request', async (t) => {
  const models = [
    local, { ...local, name: 'example:cloud' }, { ...local, name: 'example:8b-cloud' },
    { ...local, name: 'alias', remote_host: 'https://other.example' },
    { ...local, name: 'alias2', remote_model: 'example' },
    { ...local, name: 'vector', capabilities: ['embedding'] },
    { name: 'missing', size: 0 },
  ];
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ models }));
  assert.deepEqual(await listModels(), [local.name]);
  for (const name of [...models.slice(1).map(m => m.name), 'unknown']) {
    await assert.rejects(generateReport({}, name), /本机对话模型/);
  }
  for (const { arguments: [url, options] } of request.mock.calls) {
    assert.equal(url, api + 'tags');
    assert.equal(options.body, undefined);
    assert.equal(options.redirect, 'error');
  }
});

test('Ollama receives only selected natal facts and returns Markdown', async (t) => {
  const { signal } = new AbortController();
  const request = t.mock.method(globalThis, 'fetch', async url => Response.json(
    url === api + 'tags' ? { models: [local] } : { done: true, message: { content: '## 测试\n' } },
  ));
  for (const doc of [
    generateChart({ ...input, ziweiOutput: 'horoscope', targetDate: '2026-08-03', targetTime: '15:47' }),
    generateChart({ ...input, system: 'bazi' }),
  ]) {
    doc.input.name = 'private name';
    assert.equal(await generateReport(doc, local.name, signal), '## 测试');
    const [url, options] = request.mock.calls.at(-1).arguments;
    assert.equal(url, api + 'chat');
    assert.equal(options.signal, signal);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.method, 'POST');
    assert.doesNotMatch(options.body, /private name|2000|2026|14:30|15:47|Asia|120|latitude|longitude|decadal/);
    const payload = JSON.parse(options.body);
    assert.equal(payload.stream, false);
    assert.equal(payload.model, 'example:8b:local');
    assert.match(payload.messages[1].content, doc.bazi ? /日柱 丙午/ : /命宫在己丑，主星天府廟/);
  }
});

test('Ollama failures are localized and cancellation stays distinguishable', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('network error'); });
  await assert.rejects(listModels(), /无法连接/);
  await assert.rejects(listModels(AbortSignal.abort()), { name: 'AbortError' });
  request.mock.mockImplementation(async () => Response.json({ models: [local] }));
  await assert.rejects(generateReport(generateChart(input), local.name), /完整报告/);
});
