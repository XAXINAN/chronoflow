#!/usr/bin/env bash
# Build release images with immutable git-SHA tags and record image digests so a
# deployment can be identified and rolled back without trusting a mutable tag
# (review item 28).
#
# Usage:
#   scripts/build-release-images.sh [VERSION]
#
# Environment:
#   PUSH=1          docker push the resulting tags, then record registry digests
#   RELEASE_DIR     manifest directory (default: dist/release)
#   RELEASABLE=no   mark the manifest releasable=no; only this mode may build from
#                   a dirty worktree together with ALLOW_DIRTY=1 (debug builds).
#                   生产发布（默认 releasable=yes）拒绝 ALLOW_DIRTY。
#   ALLOW_DIRTY=1   build from a dirty worktree, only allowed when RELEASABLE=no
#
# Rollback: deploy the recorded digest reference, e.g.
#   AI_IMAGE=chronoflow-ai@sha256:... BUSINESS_IMAGE=chronoflow-business@sha256:... \
#     docker compose -f infra/hangzhou/compose.yaml up -d
set -euo pipefail
repo_root=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo_root"

ai_image=chronoflow-ai
business_image=chronoflow-business
python_base=python:3.14-slim@sha256:38252129834048ebaf378a26f982717f92dc6328708291e8638eb3d9c5940e58
maven_base=maven:3.9.9-eclipse-temurin-21@sha256:3a4ab3276a087bf276f79cae96b1af04f53731bec53fb2e651aca79e4b10211e
java_base=eclipse-temurin:21-jre@sha256:6685f53f44eb3e4878625c6995e05384066e9d400df2eb18fcc7888740492ec7

version=${1:-}
sha=$(git rev-parse HEAD)
short=${sha:0:12}
if [[ -z "$version" ]]; then
  version=$(git describe --tags --always 2>/dev/null || echo "0.0.0")
  version=${version#v}
fi

releasable=${RELEASABLE:-yes}
if [[ "$releasable" != "yes" && "$releasable" != "no" ]]; then
  echo 'ERROR: RELEASABLE 必须是 yes 或 no' >&2
  exit 1
fi

dirty=0
# 用 porcelain=v1 且 --untracked-files=all：未跟踪文件也必须算作脏工作区
# （TR-ARCH-07：发布必须来自干净已提交工作区，产物才可复现）。
porcelain=$(git status --porcelain=v1 --untracked-files=all)
if [[ -n "$porcelain" ]]; then
  dirty=1
  if [[ "${ALLOW_DIRTY:-0}" != "1" ]]; then
    echo 'ERROR: 工作区存在未提交或未跟踪文件；发布镜像必须来自已提交版本' >&2
    echo "$porcelain" >&2
    exit 1
  fi
  if [[ "$releasable" == "yes" ]]; then
    echo 'ERROR: 生产发布（releasable=yes）禁止 ALLOW_DIRTY=1；仅非发布调试构建可豁免（RELEASABLE=no）' >&2
    exit 1
  fi
  echo 'WARN: 使用带未提交/未跟踪文件的工作区构建，产物不可复现，releasable=no' >&2
fi

# 以 git archive HEAD 导出构建上下文，确保只含已提交内容、与清单 git_sha 一一对应，
# 未跟踪/忽略文件不会进入镜像（TR-ARCH-07）。
ctx=$(mktemp -d)
trap 'rm -rf "$ctx"' EXIT
git archive --format=tar HEAD app/backend | tar -x -C "$ctx"

ai_tags=("$ai_image:$version" "$ai_image:sha-$short")
business_tags=("$business_image:$version" "$business_image:sha-$short")

build_args=(--build-arg "APP_VERSION=$version" --build-arg "GIT_SHA=$sha")
tag_args=()
for tag in "${ai_tags[@]}"; do tag_args+=(-t "$tag"); done
docker build "${build_args[@]}" "${tag_args[@]}" -f "$ctx/app/backend/ai/Dockerfile" "$ctx/app/backend/ai"
tag_args=()
for tag in "${business_tags[@]}"; do tag_args+=(-t "$tag"); done
docker build "${build_args[@]}" "${tag_args[@]}" -f "$ctx/app/backend/server/Dockerfile" "$ctx/app/backend"

# 校验镜像内嵌的 revision 标签与清单 git_sha 一致，防止摘要与提交脱节（M-20）。
verify_revision() {
  local image=$1
  local rev
  rev=$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")
  if [[ "$rev" != "$sha" ]]; then
    echo "ERROR: $image 的 org.opencontainers.image.revision=$rev 与 git_sha=$sha 不一致" >&2
    exit 1
  fi
}
verify_revision "$ai_image:$version"
verify_revision "$business_image:$version"

if [[ "${PUSH:-0}" == "1" ]]; then
  for tag in "${ai_tags[@]}" "${business_tags[@]}"; do docker push "$tag"; done
fi

image_reference() {
  # Registry digest when the image was pushed, otherwise the local content ID.
  local image=$1
  local digest
  digest=$(docker inspect --format '{{if .RepoDigests}}{{index .RepoDigests 0}}{{end}}' "$image")
  if [[ -z "$digest" ]]; then
    digest="local:$image@$(docker inspect --format '{{.Id}}' "$image")"
  fi
  printf '%s' "$digest"
}

out_dir=${RELEASE_DIR:-dist/release}
mkdir -p "$out_dir"
manifest="$out_dir/images-$version-$short.txt"
{
  echo "version=$version"
  echo "git_sha=$sha"
  echo "dirty=$dirty"
  echo "releasable=$releasable"
  echo "built_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "builder=$(hostname)"
  echo ''
  echo "[$ai_image]"
  echo "tags=${ai_tags[*]}"
  echo "reference=$(image_reference "$ai_image:$version")"
  echo "image_id=$(docker inspect --format '{{.Id}}' "$ai_image:$version")"
  echo ''
  echo "[$business_image]"
  echo "tags=${business_tags[*]}"
  echo "reference=$(image_reference "$business_image:$version")"
  echo "image_id=$(docker inspect --format '{{.Id}}' "$business_image:$version")"
  echo ''
  echo '[base_images]'
  echo "python=$python_base"
  echo "maven=$maven_base"
  echo "java=$java_base"
} > "$manifest"

echo "release manifest: $manifest"
cat "$manifest"
echo ''
echo '回滚：使用上方 reference 摘要部署，例如'
echo "  AI_IMAGE=$(image_reference "$ai_image:$version") \\"
echo "  BUSINESS_IMAGE=$(image_reference "$business_image:$version") \\"
echo '    docker compose -f infra/hangzhou/compose.yaml up -d'
