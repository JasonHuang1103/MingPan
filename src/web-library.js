const { createHash } = require('node:crypto');
const { constants } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');

const filenames = { ziwei: '紫微.json', bazi: '八字.json' };

async function entries(dir) {
  const stat = await fs.lstat(dir).catch(() => null);
  if (!stat?.isDirectory()) return [];
  return fs.readdir(dir, { withFileTypes: true }).catch(() => []);
}

async function profileNames(root) {
  return (await entries(path.resolve(root)))
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && !entry.name.includes('\\'))
    .map(entry => entry.name);
}

async function files(dir, include) {
  const result = [];
  for (const entry of await entries(dir)) {
    const name = entry.name;
    if (!entry.isFile() || name.startsWith('.') || !include(name)) continue;
    const file = path.join(dir, name);
    const stat = await fs.lstat(file).catch(() => null);
    if (stat?.isFile()) result.push({ name, file, mtime: stat.mtimeMs, size: stat.size });
  }
  return result;
}

function reportDate(name) {
  return name.match(/\d{4}-\d{2}-\d{2}(?=\.[^.]+$)/)?.[0] || '';
}

async function profileFiles(root, name) {
  const dir = path.join(root, name);
  const documents = await files(path.join(dir, '本命'), file => Object.values(filenames).includes(file));
  const charts = {};
  for (const [system, filename] of Object.entries(filenames)) {
    const doc = documents.find(item => item.name === filename);
    if (doc) charts[system] = doc;
  }
  const reports = documents.length
    ? await files(path.join(dir, '分析'), file => /\.(md|markdown|txt)$/i.test(file)) : [];
  reports.sort((a, b) => reportDate(b.name).localeCompare(reportDate(a.name))
    || b.mtime - a.mtime || a.name.localeCompare(b.name));
  return { charts, reports };
}

async function listProfiles(root) {
  const profiles = [];
  for (const name of await profileNames(root)) {
    const { charts, reports } = await profileFiles(root, name);
    const systems = Object.keys(charts);
    if (!systems.length) continue;
    const all = [...Object.values(charts), ...reports];
    const metadata = all.map(file => [file.name, file.mtime, file.size]);
    const version = createHash('sha256').update(JSON.stringify(metadata)).digest('hex');
    const latest = Math.max(...all.map(file => file.mtime));
    profiles.push({ name, systems, reports: reports.map(file => file.name), version, latest });
  }
  profiles.sort((a, b) => b.latest - a.latest || Number(!a.reports.length) - Number(!b.reports.length)
    || a.name.localeCompare(b.name));
  return profiles.map(({ latest, ...profile }) => profile);
}

function readText(file) {
  return fs.readFile(file, { encoding: 'utf8', flag: constants.O_RDONLY | constants.O_NOFOLLOW })
    .catch(() => '');
}

async function readProfile(root, name) {
  if (!(await profileNames(root)).includes(name)) throw new Error('找不到此命盘。');
  const found = await profileFiles(root, name);
  const charts = {};
  for (const [system, doc] of Object.entries(found.charts)) {
    const text = await readText(doc.file);
    let saved;
    try { saved = JSON.parse(text.trim()); }
    catch { continue; }
    if (saved?.input && (system === 'ziwei' ? Array.isArray(saved.chart?.palaces) : saved.bazi?.pillars)) {
      charts[system] = saved;
    }
  }
  if (!Object.keys(charts).length) throw new Error('没有可读取的本命盘。');
  const reports = [];
  for (const { name, file } of found.reports) {
    const text = await readText(file);
    if (text.trim()) reports.push({ name, text });
  }
  return { charts, reports };
}

module.exports = { listProfiles, readProfile };
