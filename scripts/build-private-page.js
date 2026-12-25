// Builds a copy of the web app that needs no local server, for a private claude.ai page.
// Usage: node scripts/build-private-page.js [output directory] [destination]
// The result holds personal charts and reports. Keep it in the ignored outputs/ directory.
const fs = require('node:fs/promises');
const path = require('node:path');
const { createRequire, isBuiltin } = require('node:module');
const { listProfiles, readProfile } = require('../src/web-library');
const { bookSections, readSource } = require('../src/web-reference');

const root = path.join(__dirname, '..');

// Runs in the page: answers the app's /api/ calls with the same engine the local server uses.
function hostedApi(load) {
  const { inputFromBody, inputError } = load('src/web-server.js');
  const { generateChart } = load('src/chart.js');
  const { generateBaziLuck } = load('src/bazi-luck.js');
  const { lunarMonths } = load('src/web-reference.js');
  const download = window.fetch.bind(window);
  const file = async name => {
    const response = await download(name);
    if (!response.ok) throw new Error('missing file');
    return response.json();
  };
  const routes = {
    '/api/chart': data => generateChart(inputFromBody(data)),
    '/api/luck': data => generateBaziLuck(inputFromBody({ ...data, system: 'bazi' })),
    '/api/months': data => lunarMonths(data.year),
    '/api/library': () => file('data/library.json'),
    '/api/profile': async data => file((await file('data/library.json')).find(p => p.name === data.name).file),
    '/api/source': async data => {
      const text = (await file('data/sources.json'))[data.ref];
      if (!text) throw Object.assign(new Error(), { publicMessage: '依据资料里找不到这一条。' });
      return { ref: data.ref, text };
    },
  };
  window.fetch = async (url, options) => {
    if (!Object.hasOwn(routes, url)) return download(url, options);
    try {
      return Response.json(await routes[url](JSON.parse(options.body)));
    } catch (error) {
      const saved = !['/api/chart', '/api/luck'].includes(url);
      return Response.json({ error: error.publicMessage ?? (saved ? '无法读取资料，请检查网络后重试。' : inputError(error.message)) }, { status: 400 });
    }
  };
}

async function engine() {
  const modules = {};
  async function add(file) {
    const id = path.relative(root, file);
    if (id in modules) return id;
    const source = await fs.readFile(file, 'utf8');
    if (file.endsWith('.json')) {
      modules[id] = [`module.exports = ${source}`, {}];
      return id;
    }
    const links = {};
    modules[id] = [source, links];
    for (const [, name] of source.matchAll(/\brequire\(["']([^"']+)["']\)/g)) {
      if (!isBuiltin(name)) links[name] = await add(createRequire(file).resolve(name));
    }
    return id;
  }
  await add(path.join(root, 'src/web-server.js'));
  const body = Object.entries(modules).map(([id, [source, links]]) =>
    `${JSON.stringify(id)}: [${JSON.stringify(links)}, function (module, exports, require, process, __dirname) {\n${source}\n}],`);
  return `'use strict';
{
const modules = {
${body.join('\n')}
};
const cache = {};
// Node modules are only touched at load time here; the code that needs them never runs in the page.
const builtin = { join: () => '' };
function load(id) {
  if (cache[id]) return cache[id].exports;
  const module = cache[id] = { exports: {} };
  const [links, run] = modules[id];
  const require = name => name in links ? load(links[name]) : builtin;
  run.call(module.exports, module, module.exports, require, { versions: {}, env: {} }, '');
  return module.exports;
}
(${hostedApi})(load);
}
`;
}

function replaceAll(text, pairs) {
  for (const [from, to] of pairs) {
    if (!text.includes(from)) throw new Error(`页面文字已改动，请同步更新此脚本：${from}`);
    text = text.replace(from, () => to);
  }
  return text;
}

async function build(output, destination) {
  // Refuse to mix with files this script did not write.
  const existing = await fs.readdir(destination).catch(() => []);
  if (existing.length && !existing.includes('engine.js')) throw new Error(`${destination} 已有其他文件。`);
  await fs.rm(destination, { recursive: true, force: true });
  await fs.mkdir(path.join(destination, 'data'), { recursive: true });
  const web = path.join(root, 'web');
  for (const name of await fs.readdir(web)) {
    if (!name.startsWith('.') && name !== 'index.html') await fs.copyFile(path.join(web, name), path.join(destination, name));
  }
  const page = replaceAll(await fs.readFile(path.join(web, 'index.html'), 'utf8'), [
    ['<title>星命图 · 紫微斗数与四柱八字排盘</title>', `<title>星命图</title>
  <meta name="claude:search" content="紫微斗数与四柱八字的交互排盘和报告阅读页。可以切换档案、大限、流年和流月，边读报告边在命盘上查看依据。深色星空背景，手机和电脑都能用。Interactive Chinese astrology chart and report reader.">`],
    ['在本机排出', '排出'],
    ['自动读取本机 output 目录中的本命盘和分析报告。', '这里是发布时存入的本命盘和分析报告。'],
    ['本机版自动打开', '页面自动打开'],
    ['<h3>本机使用</h3>', '<h3>资料更新</h3>'],
    ['请按需导出命盘和报告。', '没有报告的命盘可以用 Opus 5.6 生成，结果存在这个网页里。其他新报告要重新发布后才会出现。'],
    // The viewer blocks downloads that a page starts.
    [/<button id="save"[^\n]*/.exec(await fs.readFile(path.join(web, 'index.html'), 'utf8'))[0],
      '<button id="save" hidden></button>'],
    ['<script type="module" src="app.mjs">', '<script src="engine.js"></script>\n  <script type="module" src="app.mjs">'],
  ]);
  const app = path.join(destination, 'app.mjs'), style = path.join(destination, 'style.css');
  await fs.writeFile(app, replaceAll(await fs.readFile(app, 'utf8'), [
    ['无法连接本机排盘服务。请检查 npm start 是否正在运行。', '无法读取资料，请检查网络后重试。'],
  ]));
  await fs.appendFile(style, '\n#save, [data-action="save-report"] { display: none !important; }\n');
  await fs.writeFile(path.join(destination, 'index.html'), page);
  await fs.writeFile(path.join(destination, 'engine.js'), await engine());

  const save = (name, data) => fs.writeFile(path.join(destination, 'data', name), JSON.stringify(data));
  // The page picks from these by birth month and day stem when it asks for a new report.
  const library = [], sources = await bookSections('穷通宝鉴');
  for (const [index, profile] of (await listProfiles(output)).entries()) {
    const saved = await readProfile(output, profile.name);
    await save(`p${index}.json`, saved);
    library.push({ ...profile, file: `data/p${index}.json` });
    for (const ref of saved.reports.flatMap(r => r.evidence ?? []).flatMap(item => item.典籍)) {
      const found = await readSource(ref).catch(() => null);
      if (found) sources[ref] = found.text;
    }
  }
  await save('library.json', library);
  await save('sources.json', sources);
  return library;
}

if (require.main === module) {
  const [output = path.join(root, 'output'), destination = path.join(root, 'outputs', '私密网页')] = process.argv.slice(2);
  build(path.resolve(output), path.resolve(destination))
    .then(library => console.log(`${library.length} 个档案，已写入 ${path.resolve(destination)}`))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { build };
