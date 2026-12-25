const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const { generateBaziChart } = require('./bazi');
const { generateBaziLuck } = require('./bazi-luck');
const { resolveOutputDirectory } = require('./output-path');

function writeNew(file, document) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, `${JSON.stringify(document, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
}

function writeBazi(input) {
  const directory = resolveOutputDirectory(input);
  const natalFile = path.join(directory, '本命', '八字.json');
  const luckFile = path.join(directory, '八字', '运限.json');
  const natal = generateBaziChart(input);
  const luck = generateBaziLuck(input);

  if (fs.existsSync(luckFile)) throw new Error(`Bazi luck output already exists; refusing to overwrite: ${luckFile}`);
  const natalExists = fs.existsSync(natalFile);
  if (natalExists) {
    const saved = JSON.parse(fs.readFileSync(natalFile, 'utf8'));
    // Older natal exports may omit gender, which does not affect the pillars.
    const expected = { ...natal, input: { ...natal.input } };
    if (saved.input?.gender === undefined) delete expected.input.gender;
    if (!isDeepStrictEqual(saved, expected)) {
      throw new Error(`existing Bazi natal chart does not match this birth input: ${natalFile}`);
    }
  } else {
    writeNew(natalFile, natal);
  }
  writeNew(luckFile, luck);
  return {
    output_directory: directory,
    natal: natalExists ? 'unchanged' : 'created',
    luck: '八字/运限.json',
    statistics: { decades: luck.decades.length, years: luck.years.length,
      months: luck.years.reduce((total, item) => total + item.months.length, 0) },
  };
}

module.exports = { writeBazi };
