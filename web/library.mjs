export function sameBirth(a, b) {
  return ['date', 'time', 'latitude', 'longitude', 'time_zone'].every(key => a[key] === b[key])
    && (!a.gender || !b.gender || a.gender === b.gender);
}

function subject(text) {
  const ziwei = /紫微|斗[數数]|ziwei/i.test(text);
  const bazi = /八字|四柱|子平|bazi/i.test(text);
  return ziwei && bazi ? 'both' : ziwei ? 'ziwei' : bazi ? 'bazi' : null;
}

export function classifyReport({ name, text, evidence }, systems) {
  const title = text.trim().split(/\r?\n/, 1)[0];
  const label = name + ' ' + title;
  const named = subject(name), titled = subject(title);
  let system = named || titled;
  if (!system) {
    const ziwei = /紫微|斗[數数]|三方四正|四化|星曜|(?:夫妻|官[祿禄]|[財财]帛|福德|[遷迁]移|田宅)[宮宫]/.test(text);
    const bazi = /八字|四柱|日主|十神|[年月日時时]柱/.test(text);
    if (ziwei && bazi) system = 'both';
    else if (ziwei !== bazi) system = ziwei ? 'ziwei' : 'bazi';
    else if (!ziwei && systems.length === 1) system = systems[0];
    else if (!ziwei && /命[宮宫]/.test(text)) system = 'ziwei';
  } else if (named && titled && named !== titled) system = null;
  const period = /流年|流月|大限|大[运運]/.test(label) && !/本命/.test(label);
  return { source: name, text, evidence, system, period };
}

export function choicesFor(files, key) {
  return files.filter(file => !file.system || file.system === 'both' || file.system === key);
}

export function latestReport(files, key) {
  return choicesFor(files, key).find(file => file.system && !file.period);
}
