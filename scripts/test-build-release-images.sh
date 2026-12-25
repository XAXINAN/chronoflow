#!/usr/bin/env bash
# 负向测试（H-05）：scripts/build-release-images.sh 必须拒绝脏工作区（含未跟踪文件），
# 生产发布（releasable 默认 yes）即使 ALLOW_DIRTY=1 也必须拒绝。
# 这些分支在 docker build 之前即退出，因此本测试无需 Docker。
set -euo pipefail
repo_root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# 干净克隆当前 HEAD，再覆盖为工作树中的脚本（尚未提交），确保测试针对本修复。
git clone -q "$repo_root" "$tmp/work"
cp "$repo_root/scripts/build-release-images.sh" "$tmp/work/scripts/build-release-images.sh"

run_script() {
  (cd "$tmp/work" && "$tmp/work/scripts/build-release-images.sh" "$@")
}

# 1) 未跟踪文件必须被拒绝（旧实现只查 git diff，会漏掉）。
echo untracked > "$tmp/work/untracked-file.txt"
if run_script >/dev/null 2>&1; then
  echo 'FAIL: 含未跟踪文件的工作区未被拒绝' >&2
  exit 1
fi

# 2) 生产发布在 ALLOW_DIRTY=1 下必须被拒绝（仅 RELEASABLE=no 可豁免）。
if ALLOW_DIRTY=1 run_script >/dev/null 2>&1; then
  echo 'FAIL: 生产发布在 ALLOW_DIRTY=1 下未被拒绝' >&2
  exit 1
fi

echo 'build-release-images.sh 脏工作区负向测试通过'
