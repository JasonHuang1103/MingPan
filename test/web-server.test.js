const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { generateChart } = require('../src/chart');
const { serve } = require('../src/web-server');

const birth = {
  date: '2000-08-16', time: '14:30', gender: 'female',
  latitude: 0, longitude: 120, timeZone: 'Asia/Taipei',
};

async function request(url, data, headers, output) {
  const req = Readable.from(data === undefined ? [] : [JSON.stringify(data)]);
  req.url = url;
  req.method = data === undefined ? 'GET' : 'POST';
  req.headers = { host: '127.0.0.1:4317', 'content-type': 'application/json', ...headers };
  req.socket = { localPort: 4317 };
  const res = {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    writeHead(status, values) { this.status = status; Object.assign(this.headers, values); },
    end(body) { this.body = body; },
  };
  await serve(req, res, output);
  return res;
}

test('web API returns the engine document for natal, horoscope and Bazi requests', async () => {
  for (const body of [
    { ...birth, system: 'ziwei' },
    { ...birth, targetDate: '2026-08-03', targetTime: '14:30' },
    { ...birth, system: 'bazi', gender: undefined },
  ]) {
    const response = await request('/api/chart', body, { origin: 'http://127.0.0.1:4317' });
    assert.equal(response.status, 200);
    assert.equal(response.headers['Cache-Control'], 'no-store');
    const expected = generateChart({ ...body, ziweiOutput: body.targetDate ? 'horoscope' : 'natal' });
    assert.equal(response.body, JSON.stringify(expected));
  }
});

test('web API rejects invalid fields and malformed requests', async () => {
  for (const invalid of [
    { latitude: 91 }, { longitude: [] }, { timeZone: 'Moon/Base' },
    { date: '2000-02-30' }, { gender: undefined }, { targetTime: '12:30' },
    { targetDate: '1999-12-01', targetTime: '12:30' },
  ]) {
    const response = await request('/api/chart', { ...birth, ...invalid });
    assert.equal(response.status, 400);
    assert.match(JSON.parse(response.body).error, /\p{Script=Han}/u);
  }
  assert.equal((await request('/api/chart', 'x'.repeat(5000))).status, 413);
  assert.equal((await request('/api/chart', birth, { 'content-type': 'text/plain' })).status, 415);
});

test('web server keeps chart requests same-origin and only serves public assets', async () => {
  const asset = await request('/report.mjs?v=1');
  assert.equal(asset.status, 200);
  assert.match(asset.headers['Content-Type'], /javascript/);
  assert.match(asset.headers['Content-Security-Policy'], /connect-src 'self' http:\/\/127\.0\.0\.1:11434;/);
  assert.equal((await request('/api/chart', birth, { origin: 'https://other.example' })).status, 403);
  assert.equal((await request('/api/chart', birth, { host: 'other.example:4317' })).status, 403);
  for (const file of ['/src/chart.js', '/package.json', '/output/example.json', '/../bin/ziwei-json.js']) {
    assert.equal((await request(file)).status, 404);
  }
});

test('library APIs require a same-origin JSON request and isolate each profile', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'web-server-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const name of ['甲', '乙']) {
    await fs.mkdir(path.join(root, name, '本命'), { recursive: true });
    await fs.mkdir(path.join(root, name, '分析'));
    await fs.writeFile(path.join(root, name, '本命/紫微.json'), JSON.stringify(generateChart(birth)));
    await fs.writeFile(path.join(root, name, '分析/本命.md'), name + '的报告');
  }
  const headers = { origin: 'http://127.0.0.1:4317' };
  for (const url of ['/api/library', '/api/profile']) {
    assert.equal((await request(url, undefined, headers, root)).status, 404);
    assert.equal((await request(url, {}, {}, root)).status, 403);
    assert.equal((await request(url, {}, { origin: 'null' }, root)).status, 403);
    assert.equal((await request(url, {}, { origin: 'https://other.example' }, root)).status, 403);
    assert.equal((await request(url, {}, { ...headers, 'content-type': 'text/plain' }, root)).status, 415);
  }
  const list = await request('/api/library', {}, headers, root);
  assert.equal(JSON.parse(list.body).length, 2);
  assert.doesNotMatch(list.body, /的报告|palaces/);
  const result = await request('/api/profile', { name: '甲' }, headers, root);
  assert.equal(result.headers['Cache-Control'], 'no-store');
  const profile = JSON.parse(result.body);
  assert.equal(profile.charts.ziwei.chart.palaces.length, 12);
  assert.deepEqual(profile.reports, [{ name: '本命.md', text: '甲的报告' }]);
  assert.equal((await request('/api/profile', { name: '../甲' }, headers, root)).status, 400);
});
