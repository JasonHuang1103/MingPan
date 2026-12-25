#!/usr/bin/env node

const { generateChart, parseBirthInput } = require('../src/chart');

try {
  const input = parseBirthInput(process.argv.slice(2));
  let document;
  if (input.ziweiOutput === 'batch') document = require('../src/ziwei-batch-writer').writeZiweiBatch(input);
  else if (input.system === 'bazi' && input.name) document = require('../src/bazi-writer').writeBazi(input);
  else document = generateChart(input);
  process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`Error: ${error.message}\n`);
  process.exitCode = 1;
}
