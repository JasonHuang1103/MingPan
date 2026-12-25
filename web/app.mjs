import { positions, wheel, fourPillars, zh, layers } from './chart.mjs';
import { icon, detailsHTML, renderReport, evidenceCard, sourceCard, factHTML } from './reader.mjs';
import { reportHTML, reportSections } from './report.mjs';
import { ziweiMatcher, baziMatcher, luckAt, luckLabel, parsePointer, pointerItem, sectionOf } from './evidence.mjs';
import { now, notBeforeBirth, targetOf, periodId, ziweiPeriods, baziPeriods } from './periods.mjs';
import { generateReport, listModels } from './model.mjs';
import { connect, loadReport, reportId, reportPrompt, saveReport, writeReport } from './claude.mjs';
import { exampleReport } from './example.mjs';
import { sameBirth, classifyReport, choicesFor, latestReport } from './library.mjs';

const $ = selector => document.querySelector(selector);
const board = $('#board');
const report = $('#report');
const details = $('#details');
const wide = matchMedia('(min-width: 951px)');
const demo = { date: '2000-08-16', time: '14:30', gender: 'female', latitude: 0, longitude: 120, timeZone: 'Asia/Taipei' };
let charts = {}, reports = {}, chartName, system, doc, places, selected, layer = 'natal', pendingLayer;
// mark is what the board points out: 'sanfang', 'flights' or one fact from the report.
let mark = null, target, luck = null, months = [], periods = [];
let items = [], sections = [], sectionDocs = new Map(), drawnReport, openId = null, sectionRead = 0, followAfter = 0;
let viewRequest = 0, reportRequest = 0;
let modelRequest;
const local = location.protocol !== 'file:';
const onThisMac = ['127.0.0.1', 'localhost'].includes(location.hostname);
let activeProfile, libraryReports = [], waitingForProfile = true;
// Only the private claude.ai page can ask Claude. written holds finished reports, null when none is stored; drafts holds the ones being written.
let claude = {};
const written = new Map(), drafts = new Map();

for (const el of document.querySelectorAll('[data-icon]')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));

async function post(path, data = {}) {
  const response = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }).catch(() => { throw new Error('无法连接本机排盘服务。请检查 npm start 是否正在运行。'); });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

// Latitude is recorded but never used in the calculation, and some saved charts leave it unknown.
async function calculate(data, path = '/api/chart') {
  const result = await post(path, { ...data, latitude: data.latitude ?? 0 });
  if (data.latitude === null) result.input.latitude = null;
  return result;
}

function inputOf({ input }) {
  const { date, time, gender, latitude, longitude, time_zone } = input;
  return { date, time, gender, latitude, longitude, timeZone: time_zone };
}

function press(group, key, value) {
  for (const button of $(group).querySelectorAll('button')) {
    button.setAttribute('aria-pressed', button.dataset[key] === value);
  }
}

function currentReport() {
  return reports[system] || latestReport(libraryReports, system) || written.get(claudeId());
}
const claudeId = (key = system) => reportId(lifeInput(), key);

const sameTime = (a, b) => a === b || !!a && !!b && a.date === b.date && a.time === b.time;
const lifeInput = () => charts.ziwei?.input ?? charts.bazi?.input;
const birthInput = () => inputOf({ input: lifeInput() });

async function loadLuck() {
  // Luck cycles depend on gender, which older Bazi exports leave out.
  const input = birthInput();
  luck = input.gender ? await calculate(input, '/api/luck').catch(() => null) : null;
}

async function horoscopeAt(time) {
  return sectionDocs.get(time.date + time.time)
    ?? calculate({ ...birthInput(), system: 'ziwei', targetDate: time.date, targetTime: time.time });
}

async function timeOf(section, fallback) {
  if (!section.month) return targetOf(section, { ziwei: charts.ziwei, luck, input: lifeInput(), fallback });
  const [, year, month, leap] = section.month.match(/^(\d{4})-(\d{2})(-leap)?$/) ?? [];
  if (!year) return null;
  const found = (await post('/api/months', { year: Number(year) })).find(m => m.month === Number(month) && m.leap === !!leap);
  return found ? notBeforeBirth(found.start, lifeInput()) : null;
}
const reportDay = name => name?.match(/\d{4}-\d{2}-\d{2}(?=\.[^.]+$)/)?.[0];

// Work out what each part of the report is about, then link the facts it names to that chart.
async function linkReport(current) {
  const natalStart = { system: current.system === 'both' ? null : current.system ?? system, layer: 'natal' };
  const start = sectionOf(current.source.replace(/\.[^.]+$/, ''), natalStart, 0);
  const fallback = reportDay(current.source) ?? now(lifeInput()).date;
  const found = await Promise.all(reportSections(current.text, start).map(async section => {
    const usable = charts[section.system] && !section.overview;
    return { ...section, usable, target: usable ? await timeOf(section, fallback) : null };
  }));
  const docs = new Map();
  await Promise.all(found.filter(s => s.usable && s.system === 'ziwei' && s.target).map(async ({ target: time }) => {
    const key = time.date + time.time;
    if (docs.has(key)) return;
    docs.set(key, null);
    docs.set(key, await calculate({ ...birthInput(), system: 'ziwei', targetDate: time.date, targetTime: time.time }).catch(() => null));
  }));
  const matchers = found.map(s => {
    if (!s.usable || (s.layer !== 'natal' && !s.target)) return null;
    if (s.system === 'bazi') return s.layer !== 'natal' && !luck ? null : baziMatcher(charts.bazi, s.layer, luckAt(luck, s.target, s.layer));
    const chart = s.layer === 'natal' ? charts.ziwei : docs.get(s.target.date + s.target.time);
    return chart && ziweiMatcher(chart, s.layer);
  });
  found.forEach((s, i) => {
    s.usable = !!matchers[i];
    if (s.usable) s.period = periodId(s.layer, s.system === 'ziwei' && s.target && docs.get(s.target.date + s.target.time), luckAt(luck, s.target, s.layer));
  });
  const list = [], unplaced = new Set(current.evidence ?? []);
  const add = item => list.push(item) - 1;
  const html = reportHTML(current.text, (text, n) => {
    const { system: key, target: time } = found[n];
    const links = (matchers[n]?.(text) ?? []).map(item => ({ at: item.at, text: item.text, className: item.ok ? '' : ' unmatched',
      id: add({ ...item, system: key, target: time, section: n }) }));
    for (const entry of unplaced) {
      // The judgement is quoted word for word, but the report may put bold marks inside it.
      const quoted = new RegExp([...entry.判断.trim().replaceAll('*', '')].map(c => c.replace(/[\\^$.*+?()[\]{}|/-]/, '\\$&')).join('\\**'));
      const place = text.match(quoted);
      if (!place) continue;
      unplaced.delete(entry);
      links.push({ at: place.index + place[0].length, text: '', label: '依据', className: ' source', id: add({ type: 'source', entry, section: n }) });
    }
    return links.sort((a, b) => a.at - b.at);
  });
  return { html, list, found, docs, unplaced: unplaced.size };
}

async function drawReport(force = false) {
  const current = currentReport();
  if (!force && current && current === drawnReport) return;
  const request = ++reportRequest;
  if (claude.sample && (drafts.has(claudeId()) || !current && !choicesFor(libraryReports, system).length)) return drawClaude();
  let linked = { html: '', list: [], found: [], docs: new Map(), unplaced: 0 };
  if (current?.text) linked = await linkReport(current);
  if (request !== reportRequest) return;
  drawnReport = current;
  ({ list: items, found: sections, docs: sectionDocs } = linked);
  openId = null;
  sectionRead = 0;
  const files = choicesFor(libraryReports, system);
  let note = current?.text ? current.source + ' · 解读仅供文化参考' : '还没有这张本命盘的报告。可导入 Markdown 或纯文本'
    + (onThisMac ? '，也可以使用本机 Ollama 生成报告。' : '。');
  if (current?.evidence === null) note += ' · 依据文件无法读取，请检查格式';
  else if (linked.unplaced) note += ` · 有 ${linked.unplaced} 条依据没有在正文中找到原句`;
  if (current?.warning) note += ' · ' + current.warning;
  const again = claude.sample && current && current === written.get(claudeId());
  renderReport(report, linked.html, note, { exportable: !!current?.text, canGenerate: onThisMac, claude: again && '重新生成' });
  const fromLibrary = files.includes(current);
  const count = files.length + Number(!!current?.text && !fromLibrary);
  $('#report-count').hidden = !count;
  $('#report-count').textContent = count;
  if (files.length && (!current || count > 1 || !current.system)) {
    const select = document.createElement('select');
    select.id = 'report-choice';
    select.setAttribute('aria-label', '切换分析报告');
    if (!current) {
      select.add(new Option('选择档案中的报告', ''));
      select.options[0].disabled = true;
      report.querySelector('.note').textContent = '未找到明确对应此本命盘的报告。请核对报告的体系和时间层级后选择。';
    } else if (!fromLibrary) {
      files.unshift(current);
    }
    files.forEach((file, i) => {
      const prefix = file.period ? '运限 · ' : !file.system && file !== current ? '待确认 · ' : '';
      select.add(new Option(prefix + file.source, i, false, file === current));
    });
    select.onchange = async () => {
      reports[system] = files[select.value];
      await drawReport();
      update();
      $('#report-choice')?.focus({ preventScroll: true });
    };
    report.querySelector('.report-actions').after(select);
  }
  report.scrollTop = 0;
}

// The report panel while Claude writes, or while there is nothing to read yet.
function drawClaude() {
  const id = claudeId(), draft = drafts.get(id);
  drawnReport = undefined;
  items = [];
  sections = [];
  openId = null;
  $('#report-count').hidden = true;
  if (!draft && !written.has(id)) {
    renderReport(report, '', '正在查找已生成的报告…', {});
    findReport(id).catch(error => { $('#error').textContent = error.message; });
    return;
  }
  if (!draft) {
    return renderReport(report, '<button class="primary" data-action="claude">用 Opus 5.6 生成报告</button>',
      '还没有这张本命盘的报告。生成会用掉你的 Claude 用量，只发送性别、排盘结果和典籍原文，不发送姓名和出生地。', {});
  }
  renderReport(report, reportHTML(draft.text), draft.error ?? (draft.text ? '正在写' : '正在思考') + '，通常要几分钟，请保持页面打开。',
    { claude: draft.error ? '重新生成' : '停止' });
}

async function findReport(id) {
  try { written.set(id, claude.db ? await loadReport(claude.db, id) : null); }
  catch (error) {
    if (id === claudeId()) report.querySelector('.note').textContent = error.message;
    return;
  }
  if (id === claudeId()) { await drawReport(true); update(); }
}

// One press covers every system of this chart that has no report. Pressing again rewrites the one on screen.
async function askClaude() {
  const id = claudeId();
  const running = drafts.get(id);
  if (running && !running.error) return running.controller.abort();
  const systems = activeProfile ? activeProfile.systems.filter(key => charts[key]) : lifeInput().gender ? ['ziwei', 'bazi'] : ['bazi'];
  const owner = charts;
  for (const key of systems) owner[key] ??= await calculate({ ...inputOf(doc), system: key });
  if (charts !== owner) return;
  const others = systems.filter(key => key !== system && !reports[key] && !latestReport(libraryReports, key) && !drafts.has(claudeId(key)));
  await Promise.all([system, ...others].map(key => writeOne(key, claudeId(key), key === system)));
}

async function writeOne(key, id, replace) {
  const draft = { text: '', controller: new AbortController() };
  const shown = () => lifeInput() && id === claudeId();
  drafts.set(id, draft);
  try {
    // Work out everything for this chart before the reader can open another one.
    const input = birthInput(), born = lifeInput(), target = now(born);
    const saved = { doc: charts[key], luck };
    if (shown()) await drawReport(true);
    if (!replace && claude.db && await loadReport(claude.db, id).then(found => found && written.set(id, found))) return;
    const prompt = await reportPrompt(key, { ...saved, target,
      horoscopeAt: time => calculate({ ...input, system: 'ziwei', targetDate: time.date, targetTime: time.time }),
      monthsOf: year => post('/api/months', { year }),
      sources: key === 'bazi' ? await fetch('data/sources.json').then(response => response.json())
        .catch(() => { throw new Error('无法读取典籍资料，请检查网络后重试。'); }) : {} });
    const made = await writeReport(claude.sample, prompt, { signal: draft.controller.signal,
      onText: text => { draft.text = text; if (shown()) drawDraft(draft); } });
    const result = { text: made.text, evidence: made.evidence, system: key,
      source: `${made.exact ? 'Opus 5.6' : '其他 Claude 模型'} 生成-${target.date}.md`,
      warning: [made.exact ? '' : '这次没能用上 Opus 5.6', made.quotes.length ? `有 ${made.quotes.length} 处引文不在所给的典籍里` : '', '未经人工核对'].filter(Boolean).join('，') };
    written.set(id, result);
    if (!claude.db || !await saveReport(claude.db, id, result).then(() => true, () => false)) {
      written.set(id, { ...result, warning: result.warning + '，没有存下来，关闭页面后会消失' });
    }
  } catch (error) {
    draft.error = error.message;
    // A failed rewrite leaves the earlier report in place.
    if (written.get(id) && shown()) $('#error').textContent = error.message;
  } finally {
    if (!draft.error || written.get(id)) drafts.delete(id);
    if (shown()) { await drawReport(true); update(); }
  }
}

function drawDraft(draft) {
  report.querySelector('.note').textContent = '正在写，通常要几分钟，请保持页面打开。';
  report.querySelector('article').innerHTML = reportHTML(draft.text);
}

async function openChart(result, label, text = '', source = '导入报告') {
  activeProfile = undefined;
  libraryReports = [];
  waitingForProfile = false;
  chartName = label || '我的命盘';
  const key = result.chart ? 'ziwei' : 'bazi';
  charts = { [key]: result };
  reports = text ? { [key]: { text, source, system: key } } : {};
  $('#error').textContent = '';
  await startReading(key, result.horoscope?.target);
}

async function startReading(key, time) {
  drawnReport = undefined;
  target = time ? { date: time.date, time: time.time } : now(lifeInput());
  await loadLuck();
  await setSystem(key);
}

async function setSystem(key, read = true) {
  system = key;
  doc = charts[key];
  const bazi = system === 'bazi';
  press('#systems','system',key);
  $('#name').textContent = chartName;
  const { date, time, gender } = doc.input;
  const summary = $('#summary');
  const parts = [date + ' ' + time];
  if (gender) parts.unshift(gender === 'female' ? '女命' : '男命');
  if (doc.chart) {
    const c = doc.chart;
    // Late Zi can move the calculation into a different lunar year.
    const lunar = c.lunar_date_details.year === c.calculation_lunar_date_details.year
      ? c.lunar_date.replace(/^.*?年/, c.chinese_date.split(' ')[0] + '年') : c.lunar_date;
    parts.push(`农历 ${zh(lunar)} ${zh(c.time)}`);
  }
  summary.replaceChildren(...parts.map(text => {
    const span = document.createElement('span');
    span.textContent = text;
    return span;
  }));
  for (const el of document.querySelectorAll('.ziwei-only')) el.hidden = bazi;
  $('#layers [data-layer=decadal]').textContent = luckLabel(system, 'decadal');
  $('#detail-title').textContent = bazi ? '四柱详解' : '宫位详解';
  if (!read) return;
  // A report can arrive while this one is drawn, so the board state must already fit the new chart.
  layer = 'natal';
  places = doc.chart && positions(doc, layer);
  selected = home();
  await drawReport();
  await setLayer('natal');
}

function home() {
  if (doc.bazi) return layer === 'natal' ? 'day' : layer;
  return places.find(p => p.title === '命宫').index;
}

// Show one layer at one time. Returns false when a later request has replaced this one.
async function setLayer(key, time = target, choose) {
  const request = ++viewRequest;
  let chart = charts[system], list = [];
  if (key !== 'natal') {
    if (system === 'bazi' && !luck) throw new Error('缺少性别，无法排大运。请在出生资料中补上。');
    if (system === 'ziwei') chart = doc?.horoscope && sameTime(doc.horoscope.target, time) ? doc : await horoscopeAt(time);
    if (system === 'ziwei' && key === 'monthly') {
      const { calculation_lunar_date_details: born } = chart.chart;
      list = await post('/api/months', { year: born.year + chart.horoscope.scopes.age.nominal_age - 1 });
    }
  }
  if (request !== viewRequest) return false;
  if (key !== 'natal') target = { date: time.date, time: time.time };
  doc = chart;
  layer = key;
  months = list;
  mark = null;
  places = doc.chart && positions(doc, key);
  selected = choose ?? home();
  press('#layers','layer',key);
  $('#target').hidden = key === 'natal';
  $('#target').innerHTML = icon('date') + target.date + ' ' + target.time;
  drawPeriods();
  update();
  return true;
}

function currentLuck() {
  return doc.bazi ? luckAt(luck, target, layer) : {};
}

function periodName() {
  const current = periods.find(p => p.current);
  // No decade has started yet in early childhood.
  if (!current) return layer === 'decadal' ? (doc.bazi ? '起运前' : '童限') : '';
  if (layer !== 'monthly') return current.label + (layer === 'yearly' ? ' 年' : '');
  const year = doc.bazi ? currentLuck().yearly?.year : doc.chart.calculation_lunar_date_details.year + doc.horoscope.scopes.age.nominal_age - 1;
  return `${year} 年${current.label}`;
}

function drawPeriods() {
  const strip = $('#periods');
  const key = system + layer;
  const scroll = strip.dataset.key === key ? strip.scrollLeft : null;
  periods = layer === 'natal' ? [] : doc.bazi ? baziPeriods(luck, layer, currentLuck()) : ziweiPeriods(doc, layer, target, months);
  strip.hidden = !periods.length;
  strip.dataset.key = key;
  strip.innerHTML = periods.map((p, i) => `<button data-period="${i}"${p.jump ? ' class="jump"' : ` aria-pressed="${p.current}"`}>
    <b>${p.label}</b>${p.note ? `<small>${p.note}</small>` : ''}</button>`).join('');
  const on = strip.querySelector('[aria-pressed=true]');
  if (scroll !== null) strip.scrollLeft = scroll;
  if (on && (scroll === null || on.offsetLeft < scroll || on.offsetLeft + on.offsetWidth > scroll + strip.clientWidth)) {
    strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
  }
  $('#where').innerHTML = layer === 'natal' ? (doc.bazi ? '本命四柱' : '本命盘') : `<span>${luckLabel(system, layer)} · </span>${periodName()}`;
}

const inView = section => section.system === system && section.layer === layer && section.period === periodId(layer, doc, currentLuck());
// Prefer passages about the chosen palace or pillar itself over ones that only mention a star in it.
function passages() {
  const about = item => doc.bazi ? item.key === selected || item.own?.some(id => id.startsWith(selected + '.')) : item.index === selected;
  const rank = item => (evidenceButton(items.indexOf(item))?.closest('h2,h3,h4,h5,h6') ? 0 : 2) + (['palace', 'pillar'].includes(item.type) ? 0 : 1);
  return items.filter(item => item.type !== 'source' && inView(sections[item.section]) && about(item)).sort((a, b) => rank(a) - rank(b));
}
const evidenceButton = id => report.querySelector(`[data-ev="${id}"]`);

function excerpt() {
  const [first] = passages();
  const button = first && evidenceButton(items.indexOf(first));
  const heading = button?.closest('h2,h3,h4,h5,h6');
  const block = heading ? (heading.nextElementSibling?.matches('p') ? heading.nextElementSibling : null) : button?.closest('p,li');
  return block?.innerHTML ?? '';
}

function update() {
  const view = $('#connections'), flights = $('#flights');
  view.setAttribute('aria-pressed', mark === 'sanfang');
  flights.setAttribute('aria-pressed', mark === 'flights');
  board.innerHTML = doc.bazi ? fourPillars(doc, selected, currentLuck(), mark) : wheel(doc, places, layer, selected, mark);
  drawPillarLinks();
  details.innerHTML = detailsHTML(doc, places, selected, layer, currentLuck(), excerpt(), !!currentReport()?.text);
  details.scrollTop = 0;
}

function drawPillarLinks() {
  const svg = board.querySelector('.pillars svg');
  if (!svg || !mark?.lines) return;
  const box = svg.getBoundingClientRect();
  const at = id => board.querySelector(`[data-cell="${id}"]`).getBoundingClientRect();
  svg.innerHTML = mark.lines.map(([from, to]) => {
    const a = at(from), b = at(to);
    const x = a.left + a.width / 2 - box.left, end = b.left + b.width / 2 - box.left;
    if (Math.abs(a.top - b.top) < 5) {
      const y = a.top - box.top;
      return `<path d="M${x} ${y}Q${(x + end) / 2} ${y - 26} ${end} ${y}"/>`;
    }
    const y = a.bottom - box.top, bottom = b.top - box.top;
    return `<path d="M${x} ${y}C${x} ${y + 28} ${end} ${bottom - 28} ${end} ${bottom}"/>`;
  }).join('');
}

function showTab(key) {
  details.hidden = key !== 'details';
  report.hidden = key !== 'report';
  press('#tabs','tab',key);
}

const scrollBox = () => wide.matches ? report : document.scrollingElement;
const readingTop = () => wide.matches ? report.getBoundingClientRect().top + report.querySelector('.report-actions').offsetHeight : $('.sky').getBoundingClientRect().bottom;

function scrollToPassage(element) {
  followAfter = Date.now() + 600;
  scrollBox().scrollTop += element.getBoundingClientRect().top - readingTop() - 14;
}

function closeEvidence() {
  report.querySelector('.evidence')?.remove();
  report.querySelectorAll('.ev[aria-expanded=true]').forEach(b => b.setAttribute('aria-expanded', false));
  openId = null;
}

// Switch the board to where a fact belongs, keeping the report the reader is in.
async function show(item) {
  if (item.system !== system) {
    if (drawnReport) reports[item.system] = drawnReport;
    await setSystem(item.system, false);
  }
  const choose = item.index ?? item.key ?? item.own?.[0].split('.')[0];
  // Stars keep their seats in every layer, so stay on the chart the section is about.
  const on = item.type === 'star' && sections[item.section]?.layer || item.layer;
  if (!await setLayer(on, item.target ?? target, item.type === 'flight' ? item.from : choose)) return false;
  mark = item;
  update();
  return true;
}

async function openEvidence(id) {
  const button = evidenceButton(id), item = items[id];
  closeEvidence();
  openId = id;
  followAfter = Date.now() + 600;
  button.setAttribute('aria-expanded', true);
  const card = item.type === 'source' ? sourceCard(item.entry) : document.createElement('div');
  card.className = 'evidence';
  if (item.type !== 'source') {
    if (!await show(item) || openId !== id) return;
    card.innerHTML = evidenceCard(item, doc, currentLuck(), periodName());
  }
  const block = button.closest('.report-table') ?? button.closest('p,li,h2,h3,h4,h5,h6');
  if (block.matches('li')) block.append(card); else block.after(card);
  if (item.type === 'source' && item.entry.命盘.length) await openPoint(card.querySelector('[data-action=point]'));
  const hidden = card.getBoundingClientRect().bottom + 14 - (wide.matches ? report.getBoundingClientRect().bottom : innerHeight);
  const room = button.getBoundingClientRect().top - readingTop() - 14;
  followAfter = Date.now() + 600;
  if (hidden > 0) scrollBox().scrollTop += Math.min(hidden, Math.max(0, room));
}

async function openPoint(button) {
  const card = button.closest('.evidence');
  const ref = items[openId].entry.命盘[button.dataset.index];
  for (const b of button.parentElement.children) b.setAttribute('aria-pressed', b === button);
  const fact = card.querySelector('.fact');
  fact.textContent = '';
  const missing = '命盘里找不到这一处，请核对依据文件的写法。';
  const pointer = parsePointer(ref);
  if (!pointer || !charts[pointer.section.system]) { fact.textContent = missing; return; }
  const { section } = pointer;
  const time = await timeOf(section);
  if (section.layer !== 'natal' && !time) { fact.textContent = missing; return; }
  const chart = section.system === 'ziwei' && time ? await horoscopeAt(time) : charts[section.system];
  const item = pointerItem(pointer, chart, luckAt(luck, time, section.layer));
  if (!item) { fact.textContent = missing; return; }
  if (await show({ ...item, ...section, target: time })) fact.innerHTML = factHTML(item, doc, currentLuck(), periodName());
}

async function openBook(button) {
  const quote = button.closest('.evidence').querySelector('blockquote');
  const again = button.getAttribute('aria-pressed') === 'true';
  for (const b of button.parentElement.children) b.setAttribute('aria-pressed', b === button && !again);
  quote.hidden = again;
  if (again) return;
  quote.textContent = '正在读取…';
  try { quote.textContent = (await post('/api/source', { ref: items[openId].entry.典籍[button.dataset.index] })).text.replaceAll('**', ''); }
  catch (error) { quote.textContent = error.message; }
}

function sectionInView() {
  let n = 0;
  for (const heading of report.querySelectorAll('[data-section]')) {
    if (heading.getBoundingClientRect().top > readingTop() + 90) break;
    n = Number(heading.dataset.section);
  }
  return n;
}

// While reading, keep the board on the chart and period of the section in view.
async function followReading() {
  if (report.hidden || !sections.length) return;
  const n = sectionInView();
  if (n === sectionRead) return;
  sectionRead = n;
  const section = sections[n];
  if (Date.now() < followAfter || !section.usable || inView(section)) return;
  closeEvidence();
  if (section.system !== system) {
    reports[section.system] = drawnReport;
    await setSystem(section.system, false);
  }
  await setLayer(section.layer, section.target ?? target);
}

function goToSection() {
  const n = sections.findIndex((s, i) => s.usable && inView(s) && report.querySelector(`[data-section="${i}"]`));
  if (n >= 0 && !report.hidden) scrollToPassage(report.querySelector(`[data-section="${n}"]`));
  // A period the report does not cover stays on the board until the reader reaches another section.
  followAfter = Date.now() + 600;
  sectionRead = n >= 0 ? n : sectionInView();
}

function save(text, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const birth = $('#birth form');
const placesByCity = {
  台北: [121.5654,25.033,'Asia/Taipei'], 台中: [120.6736,24.1477,'Asia/Taipei'],
  高雄: [120.3014,22.6273,'Asia/Taipei'], 香港: [114.1694,22.3193,'Asia/Hong_Kong'],
  北京: [116.4074,39.9042,'Asia/Shanghai'], 上海: [121.4737,31.2304,'Asia/Shanghai'],
  广州: [113.2644,23.1291,'Asia/Shanghai'], 深圳: [114.0579,22.5431,'Asia/Shanghai'],
  新加坡: [103.8198,1.3521,'Asia/Singapore'],
};
const fields = birth.elements;
for (const city of Object.keys(placesByCity)) fields.place.add(new Option(city,city));
for (const zone of Intl.supportedValuesOf('timeZone')) $('#zones').append(new Option(zone,zone));
fields.place.onchange = () => {
  [fields.longitude.value,fields.latitude.value,fields.timeZone.value] = placesByCity[fields.place.value] ?? ['','',''];
};
for (const f of [fields.longitude,fields.latitude,fields.timeZone]) f.oninput = () => { fields.place.value = ''; };
fields.system.onchange = () => {
  fields.gender.required = fields.system.value === 'ziwei';
  fields.gender.options[0].text = fields.gender.required ? '请选择' : '可留空';
};

function dialog(id) {
  const el = $(id);
  const error = el.querySelector('.error');
  if (error) error.textContent = '';
  el.showModal();
}

function editBirth(edit, key = system) {
  birth.reset();
  $('#birth h2').textContent = edit ? '出生资料' : '新建命盘';
  fields.system.value = key;
  fields.system.onchange();
  let note = '城市坐标为近似值，可按出生地点修改。排盘会校正真太阳时。';
  if (edit) {
    for (const [k,v] of Object.entries(inputOf(doc))) fields[k].value = v ?? '';
    fields.label.value = chartName;
    const c = doc.time_correction;
    const lateZi = doc.calculation_conventions?.effective_birth_date;
    const nextDay = lateZi && lateZi !== c.apparent_solar_date ? `晚子时按 ${lateZi} 排盘。` : '';
    note = `原盘真太阳时　${c.apparent_solar_date} ${c.apparent_solar_time}。${nextDay}重新排盘会清除已载入的报告。`;
  }
  $('#correction').textContent = note;
  dialog('#birth');
}

function dateDialog(key) {
  pendingLayer = key;
  const form = $('#date form');
  const zone = doc.input.time_zone;
  form.elements.targetDate.value = target.date;
  form.elements.targetTime.value = target.time;
  $('#date h2').textContent = '查看' + luckLabel(system, key);
  $('#date .note').textContent = '按出生地时区 ' + zone + ' 的当地时间排盘。';
  dialog('#date');
}

async function modelDialog() {
  const el = $('#model');
  const select = el.querySelector('select');
  const submit = el.querySelector('.primary');
  select.replaceChildren();
  submit.disabled = true;
  el.querySelector('[role=status]').textContent = '正在读取本机模型…';
  dialog('#model');
  modelRequest = new AbortController();
  const { signal } = modelRequest;
  try {
    const names = await listModels(signal);
    if (signal.aborted) return;
    if (!names.length) throw new Error('未发现本机对话模型。也可以直接导入已有报告。');
    for (const name of names) select.add(new Option(name,name));
    submit.disabled = false;
  } catch (e) {
    if (!signal.aborted) el.querySelector('.error').textContent = e.message;
  } finally {
    if (!signal.aborted) el.querySelector('[role=status]').textContent = '';
  }
}
$('#model').onclose = () => modelRequest?.abort();

async function readText(file) {
  const text = (await file.text()).trim();
  if (!text) throw new Error('文件没有内容，请重新选择。');
  return text;
}

$('#read input').onchange = async e => {
  if (!e.target.files.length) return;
  try {
    $('#read textarea').value = await readText(e.target.files[0]);
    $('#read .error').textContent = '';
  } catch (error) {
    $('#read textarea').value = '';
    $('#read .error').textContent = error.message;
  }
};

async function importChart(data) {
  let saved;
  try { saved = JSON.parse(await readText(data.chart)); }
  catch { throw new Error('无法读取 JSON，请选择本项目生成的本命盘。'); }
  const result = await verifyChart(saved);
  const text = data.report.name ? await readText(data.report) : '';
  await openChart(result, typeof saved.name === 'string' && saved.name || '导入命盘', text);
}

async function verifyChart(saved) {
  if (!saved?.input || (!saved.chart && !saved.bazi)) throw new Error('缺少本命盘。请选择本命目录内的紫微或八字 JSON。');
  const target = saved.horoscope?.target;
  const result = await calculate({ ...inputOf(saved), system: saved.chart ? 'ziwei' : 'bazi',
    targetDate: target?.date, targetTime: target?.time });
  if (!matches(result.time_correction, saved.time_correction) ||
      !matches(result.chart, saved.chart) || !matches(result.bazi, saved.bazi) ||
      !matches(result.ziwei_addon, saved.ziwei_addon) || !matches(result.horoscope, saved.horoscope)) {
    throw new Error('文件中的盘面与本机复算结果不符。请核对输入、版本及排盘规则。');
  }
  return result;
}

function matches(a,b) {
  if (a === b) return true;
  return a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)
    && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => matches(a[k],b[k]));
}

async function loadProfile(profile, fromDialog = false) {
  const previous = charts;
  const saved = await post('/api/profile', { name: profile.name });
  const verified = {};
  const warnings = [];
  for (const key of profile.systems) {
    try {
      verified[key] = await verifyChart(saved.charts[key]);
    } catch (error) {
      warnings.push((key === 'ziwei' ? '紫微' : '八字') + '盘无法载入。' + error.message);
    }
  }
  const keys = Object.keys(verified);
  if (!keys.length) throw new Error(warnings.join(' '));
  if (keys.length === 2 && !sameBirth(verified.ziwei.input, verified.bazi.input)) {
    throw new Error('同一档案的紫微和八字出生资料不一致。请核对本命盘文件。');
  }
  if (charts !== previous || (fromDialog ? !$('#library').open : $('dialog[open]'))) return;
  const reading = !report.hidden;
  const calculatedOnly = !profile.systems.includes(system) && !activeProfile?.systems.includes(system);
  const keep = activeProfile?.name === profile.name && sameBirth(doc.input, verified[keys[0]].input)
    && (verified[system] || calculatedOnly);
  const files = saved.reports.map(file => classifyReport(file, profile.systems));
  if (keep) {
    for (const key of Object.keys(reports)) {
      if (libraryReports.includes(reports[key])) {
        reports[key] = choicesFor(files, key).find(file => file.source === reports[key].source);
      }
    }
    verified[system] ??= charts[system];
  } else {
    reports = {};
  }
  activeProfile = profile;
  waitingForProfile = false;
  chartName = profile.name;
  charts = verified;
  libraryReports = files;
  $('#error').textContent = warnings.join(' ');
  if (keep) {
    const scroll = [details.scrollTop, report.scrollTop];
    await loadLuck();
    await drawReport(true);
    update();
    [details.scrollTop, report.scrollTop] = scroll;
  } else {
    await startReading(keys.find(key => latestReport(files, key)) || keys[0]);
    if (reading) showTab('report');
  }
}

async function libraryDialog() {
  const list = $('#profiles');
  list.textContent = '正在读取…';
  dialog('#library');
  try {
    const profiles = await post('/api/library');
    list.textContent = profiles.length ? '' : '还没有保存的本命盘。';
    for (const profile of profiles) {
      const button = document.createElement('button');
      const name = document.createElement('span');
      name.textContent = profile.name;
      const note = document.createElement('small');
      const systems = profile.systems.map(key => key === 'ziwei' ? '紫微' : '八字');
      note.textContent = systems.join(' / ') + '　·　' + profile.reports.length + ' 份报告';
      button.append(name, note);
      button.setAttribute('aria-current', activeProfile?.name === profile.name);
      button.onclick = async () => {
        list.inert = true;
        try {
          await loadProfile(profile, true);
          $('#library').close();
        } catch (error) { $('#library .error').textContent = error.message; }
        finally { list.inert = false; }
      };
      list.append(button);
    }
  } catch (error) {
    list.textContent = '';
    $('#library .error').textContent = error.message;
  }
}

let syncing = false;
async function syncLibrary() {
  if (syncing || $('dialog[open]') || (!waitingForProfile && !activeProfile)) return;
  syncing = true;
  try {
    const profiles = await post('/api/library');
    const profile = waitingForProfile ? profiles[0] : profiles.find(p => p.name === activeProfile?.name);
    if (profile && profile.version !== activeProfile?.version) await loadProfile(profile);
    else if (!profile && activeProfile) throw new Error('找不到当前档案。页面保留上次读取的内容。');
  } catch (error) {
    if (activeProfile) activeProfile.version = null;
    throw error;
  } finally { syncing = false; }
}

document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const box = form.closest('dialog');
  const button = form.querySelector('.primary');
  const error = form.querySelector('.error');
  error.textContent = '';
  const data = Object.fromEntries(new FormData(form));
  button.disabled = true;
  try {
    if (box.id === 'birth') {
      if (!data.gender) delete data.gender;
      const {label, place, ...input} = data;
      const result = await calculate(input);
      await openChart(result, label.trim());
    } else if (box.id === 'files') {
      await importChart(data);
    } else if (box.id === 'date') {
      const time = { date: data.targetDate, time: data.targetTime };
      if (system === 'bazi' && !Object.keys(luckAt(luck, time, pendingLayer)).length) throw new Error('这个时间不在大运的范围内。');
      closeEvidence();
      await setLayer(pendingLayer, time);
      goToSection();
    } else {
      let text = data.text?.trim();
      if (box.id === 'model') {
        $('#model [role=status]').textContent = '正在生成报告，关闭此窗口可取消。';
        const { signal } = modelRequest;
        text = await generateReport(doc, data.model, signal);
        if (signal.aborted) return;
      }
      if (!text) throw new Error('请填写报告内容。');
      waitingForProfile = false;
      reports[system] = { text, source: data.model || '导入报告', system };
      await drawReport();
      update();
      showTab('report');
    }
    box.close();
  } catch (err) {
    if (err.name !== 'AbortError') error.textContent = err.message;
  } finally {
    button.disabled = false;
    if (box.id === 'model') $('#model [role=status]').textContent = '';
  }
});

board.addEventListener('keydown', e => {
  if (e.target.matches('.sector') && ['Enter',' '].includes(e.key)) {
    e.preventDefault();
    e.target.dispatchEvent(new MouseEvent('click',{ bubbles: true }));
  }
});

document.addEventListener('click', async e => {
  const button = e.target.closest('button,.sector');
  if (!button) return;
  const d = button.dataset;
  if (button.hasAttribute('data-close')) return button.closest('dialog').close();
  if (button.id === 'help') return dialog('#guide');
  if (button.id === 'create') return editBirth(false, system || 'ziwei');
  if (button.id === 'open' && local) return libraryDialog();
  if (button.id === 'manual' || button.id === 'open') {
    $('#library').close();
    $('#files form').reset();
    return dialog('#files');
  }
  if (!doc) return;
  if (button.id === 'edit') return editBirth(true);
  if (button.id === 'save') return save(JSON.stringify(doc,null,2), system === 'ziwei' ? '紫微.json' : '八字.json');
  if (button.id === 'target') return dateDialog(layer);
  if (button.id === 'fold') {
    const folded = $('.sky').classList.toggle('folded');
    button.textContent = folded ? '展开命盘' : '收起命盘';
    return button.setAttribute('aria-expanded', !folded);
  }
  try { await choose(button, d, e); }
  catch (error) { $('#error').textContent = error.message; }
});

async function choose(button, d, e) {
  $('#error').textContent = '';
  if (button.id === 'connections' || button.id === 'flights') {
    const kind = button.id === 'flights' ? 'flights' : 'sanfang';
    closeEvidence();
    const on = mark !== kind;
    // Palace-stem flights belong to the natal chart, whichever period is showing.
    if (on && kind === 'flights' && layer !== 'natal') await setLayer('natal', target, selected);
    mark = on ? kind : null;
    return update();
  }
  if (d.system && system !== d.system) {
    if (!charts[d.system] && activeProfile?.systems.includes(d.system)) throw new Error('这份本命盘未通过校验。请核对文件和排盘规则。');
    if (!charts[d.system] && d.system === 'ziwei' && !doc.input.gender) return editBirth(true,'ziwei');
    if (!charts[d.system]) {
      const previous = charts;
      const result = await calculate({ ...inputOf(doc), system: d.system });
      if (previous !== charts) return;
      charts[d.system] = result;
      drawnReport = undefined;
    }
    closeEvidence();
    // One report can cover both systems. Keep it open instead of jumping to another file.
    if (drawnReport?.system === 'both') reports[d.system] = drawnReport;
    await setSystem(d.system);
    return goToSection();
  }
  if (d.layer) {
    closeEvidence();
    await setLayer(d.layer);
    return goToSection();
  }
  if (d.period) {
    closeEvidence();
    await setLayer(layer, periods[d.period].target);
    return goToSection();
  }
  if (d.tab) {
    showTab(d.tab);
    if (d.tab === 'report') goToSection();
    return;
  }
  if (d.ev) {
    if (Number(d.ev) === openId && button.closest('#report')) { closeEvidence(); mark = null; return update(); }
    const fromExcerpt = !button.closest('#report');
    if (fromExcerpt) showTab('report');
    await openEvidence(Number(d.ev));
    if (fromExcerpt) scrollToPassage(evidenceButton(d.ev));
    return;
  }
  if (d.action === 'close-evidence') {
    const from = evidenceButton(openId);
    closeEvidence();
    mark = null;
    update();
    return from?.focus({ preventScroll: true });
  }
  if (d.action === 'point') return openPoint(button);
  if (d.action === 'book') return openBook(button);
  if (d.action === 'read') {
    $('#read form').reset();
    $('#read .note').textContent = `请确认报告对应「${chartName}」的${system === 'ziwei' ? '紫微' : '八字'}本命盘。载入后将替换当前报告。`;
    dialog('#read');
  }
  if (d.action === 'model') return modelDialog();
  if (d.action === 'claude') return askClaude();
  if (d.action === 'save-report') save(currentReport().text,'本命分析.md');
  if (d.palace || d.pillar) {
    selected = d.pillar || Number(d.palace);
    if (typeof mark !== 'string') mark = null;
    closeEvidence();
    update();
    const [passage] = report.hidden || mark ? [] : passages();
    if (passage) {
      const id = items.indexOf(passage);
      await openEvidence(id);
      scrollToPassage(evidenceButton(id));
    } else if (!mark) {
      showTab('details');
      if (!wide.matches && $('.reader').getBoundingClientRect().top < readingTop()) $('.reader').scrollIntoView({ block: 'start' });
    }
    if (e.detail === 0) board.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
  }
}

const follow = () => followReading().catch(error => { $('#error').textContent = error.message; });
report.addEventListener('scroll', follow, { passive: true });
addEventListener('scroll', follow, { passive: true });
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--sky', $('.sky').offsetHeight + 'px');
  if (doc) drawPillarLinks();
}).observe($('.sky'));

let startupError;
if (local) {
  try { await syncLibrary(); }
  catch (error) { startupError = error.message; }
  const sync = () => {
    if (!document.hidden) syncLibrary().catch(error => { $('#error').textContent = error.message; });
  };
  setInterval(sync, 5000);
  document.addEventListener('visibilitychange', sync);
} else {
  $('#open span').textContent = '导入命盘';
  $('#local-link').hidden = false;
}
connect().then(async found => {
  claude = found;
  if (doc && claude.sample && !currentReport()) await drawReport(true);
}).catch(error => { $('#error').textContent = error.message; });
if (!doc) {
  try {
    await openChart(await calculate(demo), '示例命盘', exampleReport, '示例报告');
    waitingForProfile = true;
    if (startupError) $('#error').textContent = startupError;
  } catch (error) {
    $('#error').textContent = error.message;
  }
}
