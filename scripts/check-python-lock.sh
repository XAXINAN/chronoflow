#!/usr/bin/env bash
# Fail when app/backend/ai/requirements.lock or requirements-test.lock is missing
# or no longer matches its source requirements file (review item 27, M-17).
# Comments（含 pip-compile 版本头与缩进的 # via 行）会被忽略，只有包名/版本与哈希必须一致。
set -euo pipefail
repo_root=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo_root/app/backend/ai"

if ! command -v pip-compile >/dev/null 2>&1; then
  echo 'FAIL: 需要先安装 pip-tools（pip install "pip<26" pip-tools==7.6.0）' >&2
  exit 2
fi

check_lock() {
  local src=$1 lock=$2
  if [[ ! -f "$lock" ]]; then
    echo "FAIL: app/backend/ai/$lock 不存在；请按 docs/技术需求说明.md 生成" >&2
    return 1
  fi
  local tmp
  tmp=$(mktemp)
  # 以 PyPI（权威索引）解析；镜像安装时优先用镜像源并回退 PyPI，哈希固定具体制品。
  pip-compile --quiet --generate-hashes --no-strip-extras --output-file "$tmp" "$src"
  # 忽略所有注释行（含缩进的 # via 行），只比较包名/版本与哈希。
  if ! diff -u <(grep -v '^[[:space:]]*#' "$lock") <(grep -v '^[[:space:]]*#' "$tmp"); then
    echo '' >&2
    echo "FAIL: $lock 已过期。在 Python 3.14 环境执行：" >&2
    echo "  pip-compile --generate-hashes --no-strip-extras --output-file $lock $src" >&2
    rm -f "$tmp"
    return 1
  fi
  rm -f "$tmp"
  echo "$lock 与 $src 一致"
}

check_lock requirements.txt requirements.lock
check_lock requirements-test.txt requirements-test.lock
