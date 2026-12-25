const test = require('node:test');
const assert = require('node:assert/strict');
const { reportHTML, reportSections } = require('../web/report.mjs');

const link = words => text => [...text.matchAll(new RegExp(words, 'g'))]
  .map((m, id) => ({ at: m.index, text: m[0], id }));

test('links the given words in headings, bold text, lists and tables', () => {
  const html = reportHTML('# 命宫\r\n\r\n**官禄宫**旺。\n- 命宫\n\n| 命宫 | 甲 |\n| :--- | ---: |\n| 命宫 | 乙 |', link('命宫|官禄宫'));
  const button = text => `<button type="button" class="ev" data-ev="0" aria-expanded="false">${text}</button>`;
  assert.ok(html.startsWith(`<h2 data-section="1">${button('命宫')}</h2>`));
  assert.ok(html.includes(`<strong>${button('官禄宫')}</strong>旺。`));
  assert.ok(html.includes(`<ul><li>${button('命宫')}</li></ul>`));
  assert.ok(html.includes(`<th>${button('命宫')}</th>`));
  assert.ok(html.includes(`<td>${button('命宫')}</td>`));
});

test('sections follow headings, including the bold one-line titles some reports use', () => {
  const sections = reportSections('# 紫微斗数\n## 流年 2027\n### 官禄宫\n## 八字\n**格局**', { layer: 'natal' });
  assert.deepEqual(sections.map(s => [s.system, s.layer, s.year]), [
    [undefined, 'natal', undefined], ['ziwei', 'natal', undefined], ['ziwei', 'yearly', 2027],
    ['ziwei', 'yearly', 2027], ['bazi', 'natal', undefined], ['bazi', 'natal', undefined],
  ]);
});

test('never interprets HTML, injected chart attributes or remote resources', () => {
  const html = reportHTML(
    '# <img onerror=alert(1)> &lt;\n**<script>** 命宫 [链接](javascript:alert(1))\n' +
    '| <iframe> | 图片 |\n| --- | --- |\n| <svg> | ![图](https://example.org/x) |',
    link('script|onerror'),
  );
  assert.match(html, /&lt;img <button[^>]+>onerror<\/button>=alert\(1\)&gt; &amp;lt;/);
  assert.doesNotMatch(html, /<(?:img|script|iframe|svg|a)\b/);
});
