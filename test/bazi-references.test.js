const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../docs/references/bazi');
const classics = path.join(root, '典籍');
const read = (file) => fs.readFileSync(file, 'utf8');
const headings = (text) => [...text.matchAll(/^#{2,6} (.+)$/gm)].map((match) => match[1]);
const books = new Map(fs.readdirSync(classics, { recursive: true })
  .filter((file) => file.endsWith('.md'))
  .map((file) => [file.slice(0, -3).split(path.sep).join('/').normalize(), read(path.join(classics, file))]));

test('every classic heading is unique within its file so a citation has one target', () => {
  assert.equal(books.size, 24);
  for (const [name, text] of books) {
    const list = headings(text);
    assert.equal(new Set(list).size, list.length, name);
  }
});

test('sources and quotations in the rule table resolve to the local texts', () => {
  let citations = 0;
  let quotations = 0;
  for (const line of read(path.join(root, '规则表.md')).split('\n').filter((item) => item.startsWith('出处：'))) {
    let cited = '';
    for (const [name, text] of books) {
      for (const heading of headings(text)) {
        if (line.includes(`${name}/${heading}`)) { citations += 1; cited += text; }
      }
    }
    for (const [, quote] of cited ? line.matchAll(/「([^」]+)」/g) : []) {
      quotations += 1;
      assert.ok(cited.includes(quote), quote);
    }
  }
  assert.ok(citations >= 15 && quotations >= 10, `${citations} citations, ${quotations} quotations`);
});
