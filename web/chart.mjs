const traditional = '門時廚陰貞軍祿壽僕龍傷遷廟權貪鉞羅陽馬鳳閣虛財誥機輔鈴華蓋殺貴宮紅鸞運閏臘';
const simplified  = '门时厨阴贞军禄寿仆龙伤迁庙权贪钺罗阳马凤阁虚财诰机辅铃华盖杀贵宫红鸾运闰腊';
export const zh = value => [...value].map(c => simplified[traditional.indexOf(c)] ?? c).join('');
export const layers = { natal: '本命', decadal: '大限', yearly: '流年', monthly: '流月' };
export const pillars = { year: '年柱', month: '月柱', day: '日柱', hour: '时柱' };
const seals = { 祿: 'lu', 權: 'quan', 科: 'ke', 忌: 'ji' };

// Keep each fixed position and its natal stars together when the layer changes.
export function positions(doc, layer) {
  const scope = layer === 'natal' ? null : doc.horoscope.scopes[layer];
  const changes = scope?.transformations ?? doc.ziwei_addon.transformations.birth_year_transformations;
  return doc.chart.palaces.map(p => {
    const i = p.index;
    const links = scope ? doc.horoscope.scope_relations[layer][i].sanfang_sizheng
      : doc.ziwei_addon.palace_relations[i].sanfang_sizheng.palaces;
    return {
      ...p, title: zh(scope?.palace_names[i] ?? p.name).replace(/宫?$/, '宫'),
      branch: p.heavenly_stem + p.earthly_branch,
      related: [links.opposite, links.wealth, links.career].map(r => r.fixed_index ?? r.index),
      changes: changes.filter(c => c.target_palace?.index === i),
      dynamic: scope?.dynamic_stars_by_palace[i] ?? [],
    };
  });
}

function point(deg, radius) {
  const a = deg * Math.PI / 180;
  return [Math.round(Math.sin(a) * radius * 100) / 100, Math.round(-Math.cos(a) * radius * 100) / 100];
}
const ring = (r, cls = '') => `<circle r="${r}" class="${cls}"/>`;
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const sparkle = (x, y, r) => `<use href="#spark" transform="translate(${x} ${y}) scale(${r})"/>`;
const rim = `
  <defs>
    <path id="spark" d="M0-1Q.04-.06 1 0Q.06.04 0 1Q-.04.06-1 0Q-.06-.04 0-1" fill="currentColor" stroke="none"/>
    <radialGradient id="glass">
      <stop offset="0%" stop-color="#102637" stop-opacity=".75"/>
      <stop offset="52%" stop-color="#091725" stop-opacity=".8"/>
      <stop offset="81%" stop-color="#0e2134" stop-opacity=".86"/>
      <stop offset="100%" stop-color="#081422" stop-opacity=".91"/>
    </radialGradient>
    <radialGradient id="amber" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="326">
      <stop offset="48%" stop-color="#bd7e32" stop-opacity=".4"/>
      <stop offset="86%" stop-color="#b6762c" stop-opacity=".23"/>
      <stop offset="100%" stop-color="#f7b758" stop-opacity=".47"/>
    </radialGradient>
    <radialGradient id="halo">
      <stop stop-color="#fff6bb"/><stop offset=".14" stop-color="#ffcc73" stop-opacity=".68"/>
      <stop offset="1" stop-color="#e4aa52" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <circle r="344" fill="url(#glass)"/>
  <g class="engraving">
    ${ring(352, 'faint')}${ring(345)}${ring(341)}${ring(325)}${ring(283)}${ring(279, 'faint')}
    ${ring(173)}${ring(169, 'faint')}${ring(157)}${ring(153, 'faint')}
    <path d="${repeat(360, i => `M${point(i, 340)}L${point(i, i % 5 ? 335 : 328)}`)}"/>
    ${repeat(12, i => `<g transform="rotate(${i * 30 + 15})">
      <path d="M0-324V-173"/><circle cy="-344" r="3" fill="#0c1b2b"/>
      <path d="M0-290l5 7-5 7-5-7Z" fill="#102133"/>
      <circle cy="-283" r="1.5" fill="currentColor"/>
      <path d="M0-176l4 5-4 5-4-5Z" fill="#bd9b65"/>
    </g>`)}
    ${repeat(12, i => `<g transform="rotate(${i * 30})">
      <circle cy="-346" r="4.5" fill="#091625"/>
      ${sparkle(0,-346,i % 3 ? 9 : 20)}
      <circle cy="-165" r="3.5" fill="#152636"/>
    </g>`)}
    <path d="${repeat(144, i => `M${point(i * 2.5, 159)}L${point(i * 2.5, 163)}`)}"/>
  </g>`;

const dipper = [[-72,-66],[-46,-80],[-19,-77],[7,-64],[23,-37],[58,-42],[69,-77]];
const coreArt = `<g class="dipper">
  ${repeat(90, i => {
    const [x,y] = point(i * 137.5, Math.sqrt(i) * 15);
    return `<circle cx="${x}" cy="${y}" r="${i % 7 ? .75 : 1.3}" fill="#dfcaa3" opacity="${i % 7 ? .34 : .65}"/>`;
  })}
  <path d="M${dipper.join(' ')}L7-64" fill="none" stroke="currentColor"/>
  ${dipper.map(([x,y],i) => `<circle cx="${x}" cy="${y}" r="15" fill="url(#halo)"/>${sparkle(x,y,i % 3 ? 7 : 13)}
    <circle cx="${x}" cy="${y}" r="2.3" fill="#fff9d8"/>`).join('')}
  <path d="M-83 76h72m22 0h72" stroke="currentColor" opacity=".6"/>${sparkle(0,76,7)}
</g>`;

function sector(p, angle, selected, lit, marked) {
  const [x,y] = point(angle, 227);
  const [a,b] = point(angle, 303);
  const major = p.stars.major.map(s => zh(s.name));
  const names = major.join('  ') || '空宫';
  // Minor stars are not drawn on the wheel, so add the ones being pointed at.
  const shown = [...major, ...marked.filter(name => !major.includes(name))]
    .map(name => marked.includes(name) ? `<tspan class="marked">${name}</tspan>` : name).join('  ') || '空宫';
  const badges = p.changes.map(({ transformation: t }, i) =>
    `<g class="${seals[t]}" transform="translate(${(i-(p.changes.length-1)/2)*24} 43)">
      <rect x="-10" y="-10" width="20" height="20" rx="5"/><text y="5">${zh(t)}</text>
    </g>`).join('');
  const arc = `M${point(-15,325)}A325 325 0 0 1 ${point(15,325)}L${point(15,173)}A173 173 0 0 0 ${point(-15,173)}Z`;
  const state = lit === null ? '' : lit ? ' lit' : ' dim';
  return `<g class="sector${state}" tabindex="0" role="button" aria-label="${p.title}，${p.branch}，${names}" aria-pressed="${selected}" data-palace="${p.index}">
    <g transform="rotate(${angle})">
      <path class="wedge" d="${arc}"/>
      ${selected ? `<circle cy="-344" r="34" fill="url(#halo)"/>${sparkle(0,-344,23)}
        <circle cy="-165" r="19" fill="url(#halo)"/>${sparkle(0,-165,11)}` : ''}
    </g>
    <text class="branch" x="${a}" y="${b+6}">${p.branch}</text>
    <g transform="translate(${x} ${y - (badges ? 10 : 0)})">
      <text class="palace" y="-2">${p.title}</text>
      <text class="stars" y="24" xml:space="preserve">${shown}</text>${badges}
    </g>
  </g>`;
}

const hub = (title, sub) => `<circle r="74" fill="#0c1c2b" stroke="#9b835c"/><text class="palace" y="-2">${title}</text><text class="stars" y="27">${sub}</text>`;
const seal = ([x,y], change) => change
  ? `<g class="landing ${seals[change]}" transform="translate(${x} ${y})"><circle r="16"/><text y="7">${zh(change)}</text></g>`
  : `<circle cx="${x}" cy="${y}" r="8" fill="#ffdb8d"/>`;

// Route from one palace to another. A self-transformation makes a small loop.
function route(from, to, change, shift = 0) {
  const self = from === to;
  const start = point(from, 165), end = point(to + (self ? 12 : 0) + shift, 165);
  const bend = self ? point(to + 6, 95) : [(start[0] + end[0]) * .18, (start[1] + end[1]) * .18];
  return `<g class="${change ? seals[change] : 'borrowed'}"><path class="route" d="M${start}Q${bend} ${end}"/>
    <circle cx="${start[0]}" cy="${start[1]}" r="6" fill="currentColor"/></g>` + seal(end, change);
}

const traditionalSeal = { 禄: '祿', 权: '權', 科: '科', 忌: '忌' };

// What to light up and draw in the middle for the fact being checked.
function overlay(doc, places, layer, selected, mark, angle) {
  if (!mark || mark === 'sanfang') return null;
  const natal = doc.chart.palaces;
  const title = i => zh(natal[i].name).replace(/宫?$/, '宫');
  if (mark === 'flights') {
    const { flights, heavenly_stem: stem } = doc.ziwei_addon.transformations.palace_stem_flights.find(f => f.source_palace.index === selected);
    const landed = flights.filter(f => f.target_palace);
    const drawn = landed.map((f, i) => {
      const before = landed.slice(0, i).filter(other => other.target_palace.index === f.target_palace.index).length;
      return route(angle(selected), angle(f.target_palace.index), f.transformation, before * 13);
    });
    return { lit: [selected, ...landed.map(f => f.target_palace.index)], stars: landed.map(f => [f.target_palace.index, zh(f.star)]),
      art: drawn.join('') + hub(title(selected), stem + '干飞化') };
  }
  const { type, index, star, change } = mark;
  const code = traditionalSeal[change];
  if (type === 'flight') {
    return { lit: [mark.from, index], stars: [[index, star]],
      art: route(angle(mark.from), angle(index), code) + hub(`${star}化${change}`, `${title(mark.from)} → ${title(index)}`) };
  }
  if (type === 'change' && mark.ok) {
    const source = layer === 'natal' ? doc.chart.chinese_date[0] + '年生' : doc.horoscope.scopes[layer].heavenly_stem + '干' + layers[layer];
    const end = point(angle(index), 165);
    return { lit: [index], stars: [[index, star]],
      art: `<g class="${seals[code]}"><path class="route" d="M${point(angle(index), 74)}L${end}"/></g>` + seal(end, code) + hub(source, `${star}化${change}`) };
  }
  if (star) return { lit: [index], stars: [[index, star]], art: seal(point(angle(index), 165)) + hub(star, (layer === 'natal' ? '' : '本命') + title(index) + (mark.brightness ? ' · ' + mark.brightness : '')) };
  const { related, stars } = places[index];
  if (stars.major.length) return { lit: [index], stars: [], art: '' };
  return { lit: [index, related[0]], stars: [], art: route(angle(related[0]), angle(index)) + hub('借星', `${title(related[0])} → ${title(index)}`) };
}

export function wheel(doc, places, layer, selected, mark = null) {
  const c = doc.chart;
  const origin = c.palaces.find(p => p.name === '命宮').index;
  const angle = i => (i - origin) * 30;
  const scope = doc.horoscope?.scopes[layer];
  const subtitle = scope ? scope.heavenly_stem + scope.earthly_branch + ' · ' + doc.horoscope.scopes.age.nominal_age + ' 虚岁'
    : c.gender + '命 · ' + c.five_elements_class;
  const shown = overlay(doc, places, layer, selected, mark, angle);
  let center = shown?.art;
  if (mark === 'sanfang') {
    const nodes = [selected, ...places[selected].related].map(i => point(angle(i),165));
    center = `<g class="links">
    <path d="M${nodes[0]}L${nodes[2]}L${nodes[3]}Z" fill="#deb57012" stroke="currentColor" stroke-width="1.8"/>
    <path d="M${nodes[0]}L${nodes[1]}" stroke="currentColor" stroke-dasharray="6 5" stroke-width="1.8"/>
    ${nodes.map(([x,y]) => `<circle cx="${x}" cy="${y}" r="21" fill="url(#halo)"/>${sparkle(x,y,15)}`).join('')}
    <circle r="60" fill="#0c1c2b" stroke="#9b835c"/><text class="palace" y="-1">${places[selected].title}</text>
    <text class="stars" y="24">三方四正</text>
  </g>`;
  }
  center ||= `${coreArt}
    <text class="center-title" y="14">${layers[layer]}盘</text>
    <text class="subtitle" y="51">${subtitle}</text>
    <text class="rulers" y="105">命主 <tspan>${zh(c.soul)}</tspan>　身主 <tspan>${zh(c.body)}</tspan></text>`;
  return `<svg class="wheel" viewBox="-370 -370 740 740" aria-label="紫微斗数十二宫" role="group">
    ${rim}
    ${places.map(p => sector(p, angle(p.index), p.index === selected, shown ? shown.lit.includes(p.index) : null,
      shown?.stars.filter(([i]) => i === p.index).map(([, name]) => name) ?? [])).join('')}
    ${center}
  </svg>`;
}

const elementOf = p => [...p.five_elements].map(e => ({ 木: 'wood', 火: 'fire', 土: 'earth', 金: 'metal', 水: 'water' })[e]);

export function fourPillars(doc, selected, luck = {}, mark = null) {
  const all = { ...doc.bazi.pillars, ...luck };
  const lit = new Set(mark?.cells);
  const names = { ...pillars, decadal: '大运', yearly: '流年', monthly: '流月' };
  const cell = (id, key, char, note, element = '') =>
    `<span class="cell ${element}${lit.has(id) ? ' lit' : ''}" data-cell="${id}"><b>${char}</b><small>${note}</small></span>`;
  const columns = Object.entries(all).map(([key, p]) => `<button data-pillar="${key}" class="${key in luck ? 'luck' : ''}" aria-pressed="${selected === key}"
      aria-label="${names[key]}，${p.combined}">
      <strong>${names[key]}</strong>
      ${cell(key + '.stem', key, p.stem, p.stem_ten_god, elementOf(p)[0])}
      ${cell(key + '.branch', key, p.branch, p.chang_sheng, elementOf(p)[1])}
      <span class="hidden-stems">${p.hidden_stems.map((s, i) => cell(`${key}.h${i}`, key, s, p.branch_ten_gods[i])).join('')}</span>
    </button>`);
  return `<div class="pillars${mark ? ' checking' : ''}">${columns.join('')}<svg aria-hidden="true"></svg></div>`;
}
