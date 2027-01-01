#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export HOST=127.0.0.1 PUBLIC_ORIGIN=http://127.0.0.1:4280
url="$PUBLIC_ORIGIN/#/route"
if curl -fsS --max-time 1 "$PUBLIC_ORIGIN/version.json" 2>/dev/null | grep -q '"programVersion": "0.31.0"'; then
  echo "围棋社已在运行 $url"
  if [[ "${NO_OPEN:-0}" != 1 ]]; then open "$url"; fi
  exit 0
fi
if [[ ! -x ./runtime/node || "$(uname -m)" != arm64 ]]; then
  echo "此启动器需要完整的 Weiqi-Mac 文件夹和 Apple 芯片 Mac。"
  exit 1
fi
for p in 4280 4281 4282; do
  if nc -z 127.0.0.1 "$p" >/dev/null 2>&1; then
    echo "本机端口 $p 已占用。请关闭占用该端口的旧服务后再启动。"
    exit 1
  fi
done
export KATAGO_PATH="$PWD/runtime/katago"
typeset -a jobs_to_stop
function stop_weiqi_curriculum {
  trap - EXIT INT TERM HUP
  for proc in "${jobs_to_stop[@]}"; do kill "$proc" 2>/dev/null || true; done
  wait || true
}
trap stop_weiqi_curriculum EXIT
trap 'exit 0' INT TERM HUP
PORT=4280 ./runtime/node dist-server/server.mjs &
site_pid=$!
jobs_to_stop+=("$site_pid")
for name port in standard 4281 extreme 4282; do
  PORT="$port" KATAGO_ENGINE_PROFILE="$name" KATAGO_MODEL="$PWD/runtime/$name.bin.gz" ./runtime/node dist-analysis/analysis.mjs &
  jobs_to_stop+=("$!")
done
for try in {1..60}; do
  if curl -fsS --max-time 1 "$PUBLIC_ORIGIN/version.json" >/dev/null 2>&1; then
    echo "围棋社 0.31.0 已启动 $url"
    echo "本机使用。请保留这个窗口，结束时按 Control + C。"
    if [[ "${NO_OPEN:-0}" != 1 ]]; then open "$url"; fi
    wait "$site_pid"
    exit 0
  fi
  sleep .2
done
echo "未能启动本机课程服务。"
exit 1
