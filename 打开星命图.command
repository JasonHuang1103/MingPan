#!/bin/zsh
cd -- "${0:A:h}" || exit 1
export PORT=4317
url="http://127.0.0.1:$PORT/"

if /usr/bin/curl --noproxy '*' -fs --max-time 2 "$url" | /usr/bin/cmp -s web/index.html -; then
  exec /usr/bin/open "$url"
fi

if ! command -v node >/dev/null && [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
echo "使用星命图时请保留此窗口。按 Control+C 可停止服务。"
exec node src/web-server.js --open
