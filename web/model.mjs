async function ollama(endpoint, signal, payload) {
  const options = { signal, cache: 'no-store', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' };
  if (payload) {
    options.method = 'POST';
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(payload);
  }
  try {
    const response = await fetch(`http://127.0.0.1:11434/api/${endpoint}`, options);
    if (response.ok) return await response.json();
  } catch (error) {
    if (signal?.aborted || error.name === 'AbortError') throw new DOMException('已取消请求。', 'AbortError');
    throw new Error('无法连接本机 Ollama，请检查服务是否已启动并允许此页面访问。');
  }
  throw new Error('本机 Ollama 拒绝请求，请检查版本和模型是否支持本地对话。');
}

export async function listModels(signal) {
  const result = await ollama('tags', signal);
  if (!Array.isArray(result?.models)) throw new Error('无法读取本机模型列表。');
  return result.models.filter(m =>
    typeof m?.name === 'string' && /^[\w.\/-]+(?::[\w.-]+)?$/.test(m.name) && Number.isFinite(m.size) && m.size > 0 &&
    !m.remote_host && !m.remote_model && !/cloud|remote/i.test([m.name, m.model, m.details?.format].join(' ')) &&
    (!m.capabilities || (Array.isArray(m.capabilities) && m.capabilities.includes('completion')))
  ).map(m => m.name);
}

export function natalFacts(doc) {
  if (doc.bazi) {
    const labels = { year: '年柱', month: '月柱', day: '日柱', hour: '时柱' };
    return Object.entries(labels).map(([key, label]) => {
      const p = doc.bazi.pillars[key];
      const hidden = p.hidden_stems.map((stem, i) => stem + p.branch_ten_gods[i]);
      return `${label} ${p.combined}，天干${p.stem_ten_god}，藏干${hidden.join('、')}`;
    }).join('\n');
  }
  const palace = p => p.name.replace(/[宮宫]?$/, '宫');
  const star = s => s.name + (s.brightness || '') + (s.mutagen ? '生年化' + s.mutagen : '');
  return doc.chart.palaces.map(p => {
    const rel = doc.ziwei_addon.palace_relations.find(r => r.palace.index === p.index);
    const { opposite, wealth, career } = rel.sanfang_sizheng.palaces;
    return [
      palace(p) + (p.is_body_palace ? '兼身宫' : '') + '在' + p.heavenly_stem + p.earthly_branch,
      p.stars.major.length ? '主星' + p.stars.major.map(star).join('、') : '无主星，借对宫',
      ...p.stars.minor.map(star),
      '对宫' + palace(opposite), '三合' + palace(wealth) + '、' + palace(career),
    ].join('，');
  }).join('\n');
}

export async function generateReport(doc, model, signal) {
  if (!(await listModels(signal)).includes(model)) throw new Error('请选择已安装的本机对话模型。');
  const focus = doc.bazi
    ? '分别写出年柱、月柱、日柱、时柱。结合日主、月令、通根与透干，说明采用的取法。'
    : '使用完整宫名，如命宫、官禄宫。结合星曜、亮度、三方四正和生年四化。借星须注明来源，不算坐守。';
  let facts;
  try {
    facts = natalFacts(doc);
  } catch {
    throw new Error('本命资料不完整，请重新排盘。');
  }
  const result = await ollama('chat', signal, {
    // Require local inference even if a model alias changes after the tags request.
    model: /:local$/i.test(model) ? model : model + ':local',
    stream: false,
    messages: [
      { role: 'system', content: `仅据下列本命资料，用简体中文写约四百字的 Markdown 读盘笔记。用二级标题分段。
${focus} 每段先列盘面事实，再解释传统取法、条件性推论和相反线索。资料不足须说明。
只解读本命，不推算运限，不引典，不编造经历或预测事件。说明传统解释缺乏科学验证。` },
      { role: 'user', content: facts },
    ],
  });
  const content = result?.message?.content;
  if (!result?.done || result.done_reason === 'length' || typeof content !== 'string' || !content.trim()) {
    throw new Error('模型未返回完整报告，请重试或更换本机模型。');
  }
  return content.trim();
}
