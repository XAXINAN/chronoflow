# Runtime image pinned by digest; refresh it only together with a regenerated
# requirements.lock (review item 27).
FROM python:3.14-slim@sha256:38252129834048ebaf378a26f982717f92dc6328708291e8638eb3d9c5940e58

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils libreoffice-writer libreoffice-calc libreoffice-impress fonts-noto-cjk ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /srv/chronoflow/app/backend/ai

# requirements.lock pins every transitive dependency with hashes. The version
# ranges in requirements.txt are only the input for pip-compile (review item 27).
# The mirror is preferred for network locality, but some mirrors lag days behind
# PyPI; the authoritative index is the fallback so a pinned version can always be
# fetched. Hashes still pin the exact artifacts from either index.
COPY requirements.txt requirements.lock ./
RUN python -m pip install --index-url https://mirrors.aliyun.com/pypi/simple/ \
        --extra-index-url https://pypi.org/simple/ \
        --require-hashes -r requirements.lock

# Fixed UID/GID so the host can grant read access to the private-key copy through
# a dedicated group instead of making it world-readable (review items 5 and 25).
RUN groupadd --gid 10001 chronoflow \
    && useradd --uid 10001 --gid 10001 --home-dir /srv/chronoflow --no-create-home \
        --shell /usr/sbin/nologin chronoflow
COPY --chown=10001:10001 app ./app

# Version metadata is injected by scripts/build-release-images.sh (review item 28).
# Declared after the dependency layers so a new release reuses them.
ARG APP_VERSION=1.0.0
ARG GIT_SHA=unknown
LABEL org.opencontainers.image.title="chronoflow-ai" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_SHA}"

USER 10001:10001
EXPOSE 8000
# 容器默认健康探针（Compose 覆盖为 HTTPS/8443 版本）；模型超时 120s，优雅停机须不小于该值。
HEALTHCHECK --interval=20s --timeout=5s --retries=5 --start-period=40s \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/ready', timeout=4)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--timeout-graceful-shutdown", "120"]
