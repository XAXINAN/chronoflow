#!/usr/bin/env bash
set -euo pipefail

mobile_dir="$(cd "$(dirname "$0")/.." && pwd)"
credentials_file="${CHRONOFLOW_ANDROID_CREDENTIALS:-${HOME}/.config/chronoflow/android-upload.env}"

if [[ ! -r "$credentials_file" ]]; then
  echo "Android signing credentials are missing: $credentials_file" >&2
  exit 1
fi

set -a
source "$credentials_file"
set +a

for required in CHRONOFLOW_ANDROID_KEYSTORE CHRONOFLOW_ANDROID_KEYSTORE_PASSWORD CHRONOFLOW_ANDROID_KEY_ALIAS CHRONOFLOW_ANDROID_KEY_PASSWORD; do
  if [[ -z "${!required:-}" ]]; then
    echo "Android signing configuration is missing: $required" >&2
    exit 1
  fi
done

if [[ -z "${ANDROID_HOME:-}" && -z "${ANDROID_SDK_ROOT:-}" ]]; then
  if [[ -d "${HOME}/Android/Sdk" ]]; then
    ANDROID_HOME="${HOME}/Android/Sdk"
  else
    ANDROID_HOME="${HOME}/.android-sdk"
  fi
fi
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-${HOME}/.android-sdk}}"
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"

if [[ ! -f "$CHRONOFLOW_ANDROID_KEYSTORE" ]]; then
  echo "Android upload keystore is missing: $CHRONOFLOW_ANDROID_KEYSTORE" >&2
  exit 1
fi

production_env_file="$mobile_dir/.env.production"
if [[ -z "${EXPO_PUBLIC_API_URL:-}" && -f "$production_env_file" ]]; then
  EXPO_PUBLIC_API_URL="$(sed -n 's/^EXPO_PUBLIC_API_URL=//p' "$production_env_file" | head -n 1)"
fi
EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-https://chronocloud.top/api}"
if [[ "${EXPO_PUBLIC_API_URL:-}" != https://* ]]; then
  echo "Release build blocked: set EXPO_PUBLIC_API_URL to the verified HTTPS API endpoint first." >&2
  exit 1
fi
if [[ -z "${EXPO_PUBLIC_APP_FILING_NUMBER:-}" && -f "$production_env_file" ]]; then
  EXPO_PUBLIC_APP_FILING_NUMBER="$(sed -n 's/^EXPO_PUBLIC_APP_FILING_NUMBER=//p' "$production_env_file" | head -n 1)"
fi
EXPO_PUBLIC_APP_FILING_NUMBER="${EXPO_PUBLIC_APP_FILING_NUMBER:-}"
EXPO_PUBLIC_APP_FILING_NUMBER="${EXPO_PUBLIC_APP_FILING_NUMBER//[[:space:]]/}"
if [[ -z "$EXPO_PUBLIC_APP_FILING_NUMBER" ]]; then
  echo "Release build blocked: set the verified MIIT App filing number before packaging." >&2
  exit 1
fi
# 校验：形如「省简称+ICP备+数字+号-数字+A」，且不含占位符 X。
# 不使用字符类，避免 bash =~ 在 C locale 下对多字节字符报错。
_filing_tail="${EXPO_PUBLIC_APP_FILING_NUMBER##*ICP备}"
if [[ "$EXPO_PUBLIC_APP_FILING_NUMBER" != *ICP备* || "$EXPO_PUBLIC_APP_FILING_NUMBER" == *X* || "$EXPO_PUBLIC_APP_FILING_NUMBER" != *号-*A || ! "$_filing_tail" =~ ^[0-9]+号-[0-9]+A$ ]]; then
  echo "Release build blocked: EXPO_PUBLIC_APP_FILING_NUMBER is a placeholder or malformed; verify the filing number issued for application ID com.chronocloud.chronoflow first." >&2
  exit 1
fi
export EXPO_PUBLIC_APP_FILING_NUMBER
export EXPO_PUBLIC_API_URL
api_health_result="$(curl --noproxy '*' -sS --max-time 10 -o /dev/null -w '%{http_code} %{content_type}' "${EXPO_PUBLIC_API_URL%/}/health")" || {
  echo "Release build blocked: the configured HTTPS API health endpoint is unreachable." >&2
  exit 1
}
if [[ "$api_health_result" != 200\ application/json* ]]; then
  echo "Release build blocked: the configured HTTPS endpoint did not return the API health response." >&2
  exit 1
fi

cd "$mobile_dir"
# 默认构建应用商店包（剥离自更新安装器）；官网直装包使用 CHRONOFLOW_STORE_BUILD=0 以保留应用内更新。
export CHRONOFLOW_STORE_BUILD="${CHRONOFLOW_STORE_BUILD:-1}"
npx expo prebuild --platform android
cd "$mobile_dir/android"
# 默认单 worker、关闭并行构建，并限制 Gradle JVM、Kotlin 编译进程与 CMake/Ninja 并发，
# 避免 WSL 内存耗尽（见 AGENTS.md）。本地需要更高并发时仍可用对应 CHRONOFLOW_* 变量覆盖。
export CMAKE_BUILD_PARALLEL_LEVEL="${CHRONOFLOW_CMAKE_JOBS:-1}"
./gradlew assembleRelease --no-daemon --no-parallel \
  --max-workers="${CHRONOFLOW_GRADLE_WORKERS:-1}" \
  "-Dorg.gradle.jvmargs=${CHRONOFLOW_GRADLE_JVM_ARGS:--Xmx1024m -XX:MaxMetaspaceSize=512m}" \
  "-Dkotlin.daemon.jvmargs=${CHRONOFLOW_KOTLIN_DAEMON_JVM_ARGS:--Xmx1024m}" \
  "-Pkotlin.compiler.execution.strategy=${CHRONOFLOW_KOTLIN_EXECUTION_STRATEGY:-in-process}"

apk_path="$mobile_dir/android/app/build/outputs/apk/release/app-release.apk"
if [[ ! -f "$apk_path" ]]; then
  echo "Release build blocked: app-release.apk was not produced." >&2
  exit 1
fi

aapt2_bin="${CHRONOFLOW_AAPT2:-}"
if [[ -z "$aapt2_bin" ]]; then
  aapt2_bin="$(command -v aapt2 2>/dev/null || true)"
fi
if [[ -z "$aapt2_bin" ]]; then
  for sdk_root in "$ANDROID_HOME" "$ANDROID_SDK_ROOT" "${HOME}/Android/Sdk" "/opt/android-sdk"; do
    [[ -d "$sdk_root/build-tools" ]] || continue
    candidate="$(find "$sdk_root/build-tools" -maxdepth 2 -type f -name aapt2 2>/dev/null | sort -V | tail -n 1)"
    if [[ -n "$candidate" ]]; then
      aapt2_bin="$candidate"
      break
    fi
  done
fi
if [[ -z "$aapt2_bin" || ! -x "$aapt2_bin" ]]; then
  echo "Release build blocked: aapt2 is required to verify the final APK manifest." >&2
  exit 1
fi

if ! manifest_xml="$("$aapt2_bin" dump xmltree "$apk_path" --file AndroidManifest.xml)"; then
  echo "Release build blocked: failed to inspect the final APK manifest." >&2
  exit 1
fi
if ! grep -Eq 'android:usesCleartextTraffic\([^)]*\)=false([[:space:]]|$)' <<<"$manifest_xml"; then
  rm -f "$apk_path"
  echo "Release build blocked: final APK still allows cleartext traffic." >&2
  exit 1
fi
if ! grep -Eq 'android:allowBackup\([^)]*\)=false([[:space:]]|$)' <<<"$manifest_xml"; then
  rm -f "$apk_path"
  echo "Release build blocked: final APK still allows Android backup." >&2
  exit 1
fi

printf '\nAPK: %s\n' "$apk_path"
