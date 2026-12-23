import { positions, wheel, fourPillars, zh, layers } from './chart.mjs';
import { icon, detailsHTML, renderReport } from './reader.mjs';
import { generateReport, listModels } from './model.mjs';
import { exampleReport } from './example.mjs';
import { sameBirth, classifyReport, choicesFor, latestReport } from './library.mjs';

const $ = selector => document.querySelector(selector);
const board = $('#board');
const report = $('#report');
const details = $('#details');
const demo = { date: '2000-08-16', time: '14:30', gender: 'female', latitude: 0, longitude: 120, timeZone: 'Asia/Taipei' };
let charts = {}, reports = {}, chartName, system, doc, places, selected, layer, pendingLayer;
let connections = false;
let modelRequest;
const local = location.protocol !== 'file:';
let activeProfile, libraryReports = [], waitingForProfile = true;

for (const el of document.querySelectorAll('[data-icon]')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));

async function post(path, data = {}) {
  const response = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }).catch(() => { throw new Error('无法连接本机排盘服务。请检查 npm start 是否正在运行。'); });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

async function calculate(data) {
  return post('/api/chart', data);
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
  return reports[system] || latestReport(libraryReports, system);
}

function drawReport() {
  const current = currentReport();
  const files = choicesFor(libraryReports, system);
  renderReport(report, doc, current?.text, current?.source, current?.period);
  const fromLibrary = files.includes(current);
  const count = files.length + Number(!!current?.text && !fromLibrary);
  $('#report-count').hidden = !count;
  $('#report-count').textContent = count;
  if (fromLibrary && !current.period && current.system) {
    const label = count > 1 ? '' : current.source + ' · ';
    report.querySelector('.note').textContent = label + '来自命盘库 · 本命解读仅供文化参考';
  }
  if (files.length && (!current || count > 1 || current.period || !current.system)) {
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
    select.onchange = () => {
      reports[system] = files[select.value];
      drawReport();
      update();
      $('#report-choice')?.focus({ preventScroll: true });
    };
    report.querySelector('.report-actions').after(select);
  }
  report.scrollTop = 0;
}

function openChart(result, label, text = '', source = '导入报告') {
  activeProfile = undefined;
  libraryReports = [];
  waitingForProfile = false;
  chartName = label || '我的命盘';
  const key = result.chart ? 'ziwei' : 'bazi';
  charts = { [key]: result };
  reports = { [key]: { text, source } };
  connections = false;
  $('#error').textContent = '';
  setSystem(key);
}

function setSystem(key) {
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
  $('#layers').hidden = $('#legend').hidden = bazi;
  $('#detail-title').textContent = bazi ? '四柱详解' : '宫位详解';
  drawReport();
  setLayer('natal');
}

function setLayer(key) {
  layer = key;
  places = doc.chart && positions(doc, key);
  selected = doc.bazi ? 'day' : places.find(p => p.title === '命宫').index;
  press('#layers','layer',key);
  $('#target').hidden = key === 'natal';
  if (key !== 'natal') {
    const {date,time} = doc.horoscope.target;
    $('#target').innerHTML = icon('date') + date + ' ' + time;
  }
  showTab('details');
}

function highlight(jump) {
  if (report.hidden) return;
  const refs = report.querySelectorAll('article button');
  for (const b of refs) b.classList.toggle('highlight', (b.dataset.palace ?? b.dataset.pillar) === String(selected));
  if (jump) {
    const ref = report.querySelector(':is(h2,h3,h4,h5,h6) .highlight') || report.querySelector('.highlight');
    if (ref) report.scrollTop += ref.getBoundingClientRect().top - report.getBoundingClientRect().top - 80;
    else report.scrollTop = 0;
  }
}

function update(jump = false) {
  $('#connections').setAttribute('aria-pressed', connections);
  board.innerHTML = doc.bazi ? fourPillars(doc,selected) : wheel(doc,places,layer,selected,connections);
  details.innerHTML = detailsHTML(doc, places, selected, layer, report.querySelector('article'));
  details.scrollTop = 0;
  highlight(jump);
}

function showTab(key, jump = false) {
  if (key === 'report' && layer !== 'natal') setLayer('natal');
  details.hidden = key !== 'details';
  report.hidden = key !== 'report';
  press('#tabs','tab',key);
  if (key === 'report' && !jump) report.scrollTop = 0;
  update(jump);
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
  const current = doc.horoscope?.target;
  const zone = doc.input.time_zone;
  form.elements.targetDate.value = current?.date || new Date().toLocaleDateString('sv-SE',{ timeZone: zone });
  form.elements.targetTime.value = current?.time || '12:00';
  $('#date h2').textContent = '查看' + layers[key];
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
  openChart(result, typeof saved.name === 'string' && saved.name || '导入命盘', text);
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
    verified[system] = doc;
  } else {
    reports = {};
    connections = false;
  }
  activeProfile = profile;
  waitingForProfile = false;
  chartName = profile.name;
  charts = verified;
  libraryReports = files;
  $('#error').textContent = warnings.join(' ');
  if (keep) {
    const scroll = [details.scrollTop, report.scrollTop];
    drawReport();
    update();
    [details.scrollTop, report.scrollTop] = scroll;
  } else {
    setSystem(keys.find(key => latestReport(files, key)) || keys[0]);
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
      openChart(result, label.trim());
    } else if (box.id === 'files') {
      await importChart(data);
    } else if (box.id === 'date') {
      doc = charts[system] = await calculate({ ...inputOf(doc), ...data });
      setLayer(pendingLayer);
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
      reports[system] = { text, source: data.model || '导入报告' };
      drawReport();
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
  if (button.id === 'connections') { connections = !connections; return update(); }
  if (button.id === 'target') return dateDialog(layer);
  if (d.system && system !== d.system) {
    if (!charts[d.system] && activeProfile?.systems.includes(d.system)) {
      $('#error').textContent = '这份本命盘未通过校验。请核对文件和排盘规则。';
      return;
    }
    if (!charts[d.system] && d.system === 'ziwei' && !doc.input.gender) return editBirth(true,'ziwei');
    try {
      if (!charts[d.system]) {
        const previous = charts;
        const result = await calculate({ ...inputOf(doc), system: d.system });
        if (previous !== charts) return;
        charts[d.system] = result;
      }
      const reading = !report.hidden;
      setSystem(d.system);
      if (reading && activeProfile) showTab('report');
      $('#error').textContent = '';
    } catch (error) { $('#error').textContent = error.message; }
  }
  if (d.layer) {
    if (d.layer === 'natal' || doc.horoscope) setLayer(d.layer);
    else dateDialog(d.layer);
  }
  if (d.tab) showTab(d.tab, button.closest('.excerpt') !== null);
  if (d.action === 'read') {
    $('#read form').reset();
    $('#read .note').textContent = `请确认报告对应「${chartName}」的${system === 'ziwei' ? '紫微' : '八字'}本命盘。载入后将替换当前报告。`;
    dialog('#read');
  }
  if (d.action === 'model') return modelDialog();
  if (d.action === 'save-report') save(currentReport().text,'本命分析.md');
  if (d.palace || d.pillar) {
    const fromBoard = board.contains(button);
    selected = d.pillar || Number(d.palace);
    update(fromBoard);
    if (e.detail === 0 && !report.contains(button)) board.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    if (matchMedia('(max-width: 950px)').matches) {
      if (fromBoard && !report.hidden) $('#tabs').scrollIntoView({block:'start'});
      else board.scrollIntoView({block:'start'});
    }
  }
});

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
if (!doc) {
  try {
    openChart(await calculate(demo), '示例命盘', exampleReport, '示例报告');
    waitingForProfile = true;
    if (startupError) $('#error').textContent = startupError;
  } catch (error) {
    $('#error').textContent = error.message;
  }
}
