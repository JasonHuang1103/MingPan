const test = require('node:test');
const assert = require('node:assert/strict');
const { reportHTML } = require('../web/report.mjs');

const palaces = [
  { index: 0, name: '命宮' },
  { index: 4, name: '官祿', is_body_palace: true },
  { index: 8, name: '財帛' },
  { index: 11, name: '僕役' },
];

test('links traditional and simplified labels to chart indices, including the body palace', () => {
  const html = reportHTML('# 命宫\r\n\r\n**官禄宫**、身宮、財帛宮、交友宫。\n日柱与夫妻宫。', palaces);
  assert.match(html, /<h2><button type="button" data-palace="0">命宫<\/button><\/h2>/);
  assert.match(html, /<strong><button type="button" data-palace="4">官禄宫<\/button><\/strong>/);
  assert.match(html, /data-palace="4">身宮/);
  assert.match(html, /data-palace="8">財帛宮/);
  assert.match(html, /data-palace="11">交友宫/);
  assert.match(html, /日柱与夫妻宫。/);
});

test('renders lists and tables and links only the four pillars in Bazi mode', () => {
  const html = reportHTML('- 年柱\n- 月柱\n1. 日柱\n\n| 時柱 | 命宫 |\n| :--- | ---: |\n| 时柱 | 甲 |', []);
  assert.match(html, /<ul><li>.*data-pillar="year">年柱.*data-pillar="month">月柱.*<\/ul>/);
  assert.match(html, /<ol><li>.*data-pillar="day">日柱.*<\/ol>/);
  assert.match(html, /<th>.*data-pillar="hour">時柱.*<th>命宫<\/th>/);
  assert.match(html, /<td>.*data-pillar="hour">时柱.*<td>甲<\/td>/);
});

test('never interprets HTML, injected chart attributes or remote resources', () => {
  const html = reportHTML(
    '# <img onerror=alert(1)> &lt;\n**<script>** 命宫 [链接](javascript:alert(1))\n' +
    '| <iframe> | 图片 |\n| --- | --- |\n| <svg> | ![图](https://example.org/x) |',
    [{ index: '3" onclick="alert(1)', name: '命宮' }],
  );
  assert.match(html, /&lt;img onerror=alert\(1\)&gt; &amp;lt;/);
  assert.doesNotMatch(html, /<(?:img|script|iframe|svg|a|button)\b|onclick=/);
});

test('period readings have no natal palace or pillar links', () => {
  assert.equal(reportHTML('## 流年命宫和日柱', null), '<h3>流年命宫和日柱</h3>');
});
