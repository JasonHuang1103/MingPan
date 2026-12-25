const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { generateChart, parseBirthInput } = require('./chart');
const { generateBaziLuck } = require('./bazi-luck');
const { listProfiles, readProfile } = require('./web-library');
const { lunarMonths, readSource } = require('./web-reference');
const { tailnet } = require('./web-remote');

const web = path.join(__dirname, '..', 'web');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
};

function inputFromBody(body) {
  // Only expose the calculation flags. No output paths or batch requests.
  const flags = [];
  for (const key of ['date', 'time', 'latitude', 'longitude', 'timeZone', 'gender', 'system', 'targetDate', 'targetTime']) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' && typeof value !== 'number') throw new Error('invalid value');
    flags.push('--' + key.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase()), String(value));
  }
  if (body.targetDate !== undefined || body.targetTime !== undefined) {
    flags.push('--ziwei-output', 'horoscope');
  }
  return parseBirthInput(flags);
}

const chartFromBody = body => generateChart(inputFromBody(body));

function inputError(message) {
  if (/does not exist|ambiguous/.test(message)) return '所选时区在该时刻有跳时或重复时间，请核对日期和时间。';
  if (/time-zone/.test(message)) return '请输入有效的时区，例如 Asia/Taipei。';
  if (/latitude|longitude/.test(message)) return '请填写经度（−180 至 180）和纬度（−90 至 90）。';
  if (/gender/.test(message)) return '请选择性别。';
  if (/before birth/.test(message)) return '运限时间不能早于出生时间。';
  if (/luck cycles require/.test(message)) return '八字大运的出生日期须在 1582-10-15 或之后。';
  if (/age range/.test(message)) return '运限时间超出支持的年龄范围。';
  if (/1582-10-15/.test(message)) return '紫微排盘的出生日期和校正日期须在 1582-10-15 或之后。';
  if (/date|time/.test(message)) return '请检查日期和时间，格式为 YYYY-MM-DD 和 HH:mm。';
  return '无法排盘，请检查输入资料。';
}

async function serve(req, res, output = path.join(__dirname, '..', 'output'), findTailnet = tailnet) {
  const { host, origin } = req.headers;
  const port = req.socket.localPort;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self' http://127.0.0.1:11434; object-src 'none'; base-uri 'none'; form-action 'none'");
  function json(status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  }

  if ([`127.0.0.1:${port}`, `localhost:${port}`].includes(host)) {
    if (origin && origin !== `http://${host}`) return json(403, { error: '仅限本机访问。' });
  } else {
    // Tailscale Serve sets this login header itself and never for public Funnel traffic.
    const remote = req.headers['tailscale-user-login'] && await findTailnet();
    if (!remote || host !== remote.host || req.headers['tailscale-user-login'] !== remote.login
      || (origin && origin !== `https://${host}`)) return json(403, { error: '仅限本机，或本人 Tailscale 网络中的设备访问。' });
  }
  const route = req.url.split('?')[0];
  const library = route === '/api/library' || route === '/api/profile';
  if ((['/api/chart', '/api/luck', '/api/months', '/api/source'].includes(route) || library) && req.method === 'POST') {
    if (library && !origin) return json(403, { error: '请从本机命盘库打开。' });
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json(415, { error: '请使用 JSON 格式。' });
    }
    try {
      let body = '';
      for await (const chunk of req.setEncoding('utf8')) {
        body += chunk;
        if (body.length > 4096) return json(413, { error: '输入资料过长。' });
      }
      const data = JSON.parse(body);
      if (route === '/api/library') return json(200, await listProfiles(output));
      if (route === '/api/profile') return json(200, await readProfile(output, data.name));
      if (route === '/api/months') return json(200, lunarMonths(data.year));
      if (route === '/api/source') return json(200, await readSource(data.ref));
      if (route === '/api/luck') return json(200, generateBaziLuck(inputFromBody({ ...data, system: 'bazi' })));
      return json(200, chartFromBody(data));
    } catch (error) {
      if (library) return json(400, { error: '无法读取命盘，请检查本命盘文件。' });
      if (error.publicMessage) return json(400, { error: error.publicMessage });
      return json(400, { error: inputError(error.message) });
    }
  }

  const file = route === '/' ? '/index.html' : route;
  const type = types[path.extname(file)];
  if (req.method === 'GET' && type && !file.includes('..')) {
    const resolved = await fs.realpath(path.join(web, file)).catch(() => null);
    if (resolved?.startsWith(web + path.sep)) {
      const data = await fs.readFile(resolved).catch(() => null);
      if (data) {
        res.writeHead(200, { 'Content-Type': type });
        return res.end(data);
      }
    }
  }
  return json(404, { error: '找不到此页面。' });
}

if (require.main === module) {
  const server = http.createServer(serve);
  server.listen(Number(process.env.PORT || 4317), '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/`;
    console.log(url);
    if (process.argv.includes('--open') && process.platform === 'darwin') {
      require('node:child_process').execFile('/usr/bin/open', [url]);
    }
  });
}

module.exports = { serve, inputFromBody, inputError };
