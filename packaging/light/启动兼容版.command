#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' '请安装 Node.js 22.22.2+ 或 24.15+，或改用 Apple 芯片 Mac 整合版。'
  read -r answer || true
  exit 1
fi
exec node start-webkit.mjs
