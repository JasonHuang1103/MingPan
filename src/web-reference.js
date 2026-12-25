const fs = require('node:fs/promises');
const path = require('node:path');
const { LunarYear, Solar } = require('lunar-typescript');

const references = path.join(__dirname, '..', 'docs', 'references', 'bazi');

function publicError(message) {
  return Object.assign(new Error(message), { publicMessage: message });
}

function lunarMonths(year) {
  if (!Number.isInteger(year) || year < 1582 || year > 9998) throw publicError('请选择有效的农历年份。');
  return LunarYear.fromYear(year).getMonths().filter(month => month.getYear() === year).map(month => ({
    month: Math.abs(month.getMonth()), leap: month.isLeap(),
    start: Solar.fromJulianDay(month.getFirstJulianDay()).toYmd(),
  }));
}

async function bookFiles(dir = '典籍') {
  const list = [];
  for (const entry of await fs.readdir(path.join(references, dir), { withFileTypes: true }).catch(() => [])) {
    const name = `${dir}/${entry.name}`;
    if (entry.isDirectory()) list.push(...await bookFiles(name));
    else if (entry.isFile() && name.endsWith('.md')) list.push(name);
  }
  return list;
}

// Refs look like 穷通宝鉴/七月丙火 or 规则表/地支六合: a file, then a heading unique within it.
async function readSource(ref) {
  const missing = publicError('本地依据资料里找不到这一条。');
  if (typeof ref !== 'string') throw missing;
  const split = ref.lastIndexOf('/');
  const book = ref.slice(0, split), title = ref.slice(split + 1);
  const file = ['规则表.md', ...await bookFiles()].find(name => name === `${book}.md` || name === `典籍/${book}.md`);
  if (split < 1 || !file) throw missing;
  const lines = (await fs.readFile(path.join(references, file), 'utf8')).split(/\r?\n/);
  const start = lines.findIndex(line => line.replace(/^#+\s+/, '').trim() === title && line.startsWith('#'));
  if (start < 0) throw missing;
  const level = lines[start].match(/^#+/)[0].length;
  const length = lines.slice(start + 1).findIndex(line => /^#+\s/.test(line) && line.match(/^#+/)[0].length <= level);
  return { ref, text: lines.slice(start + 1, length < 0 ? undefined : start + 1 + length).join('\n').trim() };
}

// Every lowest-level section of one book that has text of its own, as { ref: text }.
async function bookSections(book) {
  const text = await fs.readFile(path.join(references, '典籍', book + '.md'), 'utf8');
  const refs = [...text.matchAll(/^####\s+(.+)$/gm)].map(([, title]) => `${book}/${title.trim()}`);
  const found = await Promise.all(refs.map(readSource));
  return Object.fromEntries(found.filter(({ text }) => text).map(({ ref, text }) => [ref, text]));
}

module.exports = { bookSections, lunarMonths, readSource };
