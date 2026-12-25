#!/usr/bin/env bash
# 部署后检查（H-04）：断言业务容器没有注入 PostgreSQL 超级用户密码。
# 设计文档 §13：POSTGRES_PASSWORD 只用于建库、db-init 和授权，不再交给业务进程；
# server 业务模块用 chronoflow_app、ai 模块用 chronoflow_ai，密码分别由
# APP_DB_PASSWORD / AI_DB_PASSWORD 注入。
#
# 用法（在 infra/hangzhou 部署目录，或显式传入容器名/ID）：
#   ./check-server-env.sh [container-name-or-id]
# 默认定位 chronoflow-mobile-api 项目的 server 服务容器。
set -euo pipefail

container="${1:-}"
if [[ -z "$container" ]]; then
  container=$(docker compose -p chronoflow-mobile-api -f ./compose.yaml ps -q server 2>/dev/null || true)
fi
if [[ -z "$container" ]]; then
  echo 'FAIL: 未找到业务容器；请以参数传入容器名，例如 ./check-server-env.sh chronoflow-mobile-api-server-1' >&2
  exit 1
fi

if docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$container" \
    | grep -q '^POSTGRES_PASSWORD='; then
  echo "FAIL: 业务容器 $container 的环境包含 POSTGRES_PASSWORD" >&2
  exit 1
fi
echo "OK: 业务容器 $container 不包含 POSTGRES_PASSWORD"
