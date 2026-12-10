# Build and runtime images pinned by digest (review item 27).
FROM maven:3.9.9-eclipse-temurin-21@sha256:3a4ab3276a087bf276f79cae96b1af04f53731bec53fb2e651aca79e4b10211e AS build
WORKDIR /workspace
COPY pom.xml .
COPY src ./src
RUN mkdir -p /workspace/healthcheck && javac --release 21 -d /workspace/healthcheck src/main/healthcheck/HealthCheck.java
RUN mvn -B -Dmaven.test.skip=true package

FROM eclipse-temurin:21-jre@sha256:6685f53f44eb3e4878625c6995e05384066e9d400df2eb18fcc7888740492ec7
ENV SERVER_ADDRESS=0.0.0.0
WORKDIR /app
# Non-root runtime user (review item 5); the healthcheck classes stay readable
# through --chown because the probe runs as this user.
RUN groupadd --gid 10001 chronoflow \
    && useradd --uid 10001 --gid 10001 --home-dir /app --no-create-home \
        --shell /usr/sbin/nologin chronoflow
COPY --from=build --chown=10001:10001 /workspace/target/chronoflow-business-0.1.0-SNAPSHOT.jar app.jar
COPY --from=build --chown=10001:10001 /workspace/healthcheck /app/healthcheck
# Version metadata is injected by scripts/build-release-images.sh (review item 28).
# Declared after the runtime files so the build stage stays cached.
ARG APP_VERSION=dev
ARG GIT_SHA=unknown
LABEL org.opencontainers.image.title="chronoflow-business" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_SHA}"
USER 10001:10001
EXPOSE 8081
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
