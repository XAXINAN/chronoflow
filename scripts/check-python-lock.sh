#!/usr/bin/env bash
# Fail when app/backend/python/requirements.lock is missing or no longer matches
# requirements.txt (review item 27). Comments are ignored so the pip-compile
# version header does not create false failures; package pins and hashes must match.
set -euo pipefail
repo_root=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo_root/app/backend/python"

if [[ ! -f requirements.lock ]]; then
  echo 'FAIL: app/backend/python/requirements.lock 不存在；请按 docs/development.md 生成' >&2
  exit 1
fi
if ! command -v pip-compile >/dev/null 2>&1; then
  echo 'FAIL: 需要先安装 pip-tools（pip install "pip<26" pip-tools==7.6.0）' >&2
  exit 2
fi

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
# 以 PyPI（权威索引）解析；镜像安装时优先用镜像源并回退 PyPI，哈希固定具体制品。
pip-compile --quiet --generate-hashes --no-strip-extras --output-file "$tmp" requirements.txt
if ! diff -u <(grep -v '^#' requirements.lock) <(grep -v '^#' "$tmp"); then
  echo '' >&2
  echo 'FAIL: requirements.lock 已过期。在 Python 3.14 环境执行：' >&2
  echo '  pip-compile --generate-hashes --no-strip-extras --output-file requirements.lock requirements.txt' >&2
  exit 1
fi
echo 'requirements.lock 与 requirements.txt 一致'
