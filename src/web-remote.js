const { execFile } = require('node:child_process');

const commands = ['tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/opt/homebrew/bin/tailscale', '/usr/local/bin/tailscale'];

function run(command) {
  return new Promise(resolve => {
    execFile(command, ['status', '--json'], { timeout: 5000, maxBuffer: 1 << 24 }, (error, stdout) => resolve(error ? '' : stdout));
  });
}

function parseStatus(text) {
  try {
    const { Self, User } = JSON.parse(text);
    const host = Self.DNSName.replace(/\.$/, '');
    const login = User[Self.UserID].LoginName;
    return host && login ? { host, login } : null;
  } catch { return null; }
}

let cached, expires = 0;
// This Mac's own Tailscale name and account, or null when Tailscale is not running.
function tailnet() {
  if (Date.now() > expires) {
    expires = Date.now() + 60_000;
    cached = (async () => {
      for (const command of commands) {
        const found = parseStatus(await run(command));
        if (found) return found;
      }
      return null;
    })();
  }
  return cached;
}

module.exports = { parseStatus, tailnet };
