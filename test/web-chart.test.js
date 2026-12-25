const test = require('node:test');
const assert = require('node:assert/strict');
const { generateChart } = require('../src/chart');
const { positions, wheel, fourPillars } = require('../web/chart.mjs');
const { reportHTML } = require('../web/report.mjs');
const { ziweiMatcher } = require('../web/evidence.mjs');
const { exampleReport } = require('../web/example.mjs');

const input = {
  date: '2000-08-16', time: '14:30', gender: 'female',
  latitude: 0, longitude: 120, timeZone: 'Asia/Taipei',
};
const doc = generateChart({ ...input, ziweiOutput: 'horoscope', targetDate: '2026-02-17', targetTime: '12:00' });

test('every sample section refers to its own natal position, including empty palaces', () => {
  const list = positions(doc, 'natal');
  const match = ziweiMatcher(doc);
  const html = reportHTML(exampleReport, text => match(text).map(item => ({ ...item, id: item.index })));
  for (const p of list) {
    assert.ok(html.includes(`data-ev="${p.index}" aria-expanded="false">${p.title}</button></h3>`));
  }
  assert.equal(list[11].title, '命宫');
  assert.deepEqual(list[11].related.map(i => list[i].title), ['迁移宫', '财帛宫', '官禄宫']);
  assert.deepEqual(list[7].stars.major, []);
  const svg = wheel(doc, list, 'natal', 7, 'sanfang');
  assert.equal(svg.match(/class="sector"/g).length, 12);
  assert.match(svg, /财帛宫，乙酉，空宫" aria-pressed="true"/);
  assert.doesNotMatch(svg, /NaN|undefined/);
});

test('switching layers moves labels and seals but leaves the natal positions intact', () => {
  for (const layer of ['decadal', 'yearly', 'monthly']) {
    const list = positions(doc, layer);
    const scope = doc.horoscope.scopes[layer];
    assert.equal(list[scope.index].title, '命宫');
    assert.equal(new Set(list.map(p => p.title)).size, 12);
    for (const p of list) {
      const overlay = doc.horoscope.palace_overlays[p.index].scopes[layer];
      assert.deepEqual(p.changes, overlay.transformations_targeting_here);
      assert.deepEqual(p.dynamic, overlay.dynamic_stars);
      assert.equal(p.stars, doc.chart.palaces[p.index].stars);
      assert.equal(list[p.related[0]].related[0], p.index);
    }
  }
  assert.equal(positions(doc, 'yearly')[8].changes[0].transformation, '祿');
  assert.equal(positions(doc, 'natal')[8].changes[0].transformation, '忌');
});

test('Bazi buttons keep the pillar keys used by the report', () => {
  const html = fourPillars(generateChart({ ...input, system: 'bazi' }), 'day');
  assert.match(html, /data-pillar="day" class="" aria-pressed="true"/);
  assert.match(html, /data-cell="day.stem"><b>丙<\/b>/);
  assert.match(html, /data-cell="day.branch"><b>午<\/b>/);
  assert.equal(html.match(/data-pillar=/g).length, 4);
  assert.doesNotMatch(html, /style=/);
});
