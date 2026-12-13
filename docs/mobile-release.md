# 移动端构建与发布

## 应用身份

Android application ID 和 iOS bundle ID 为 `com.chronocloud.chronoflow`，显示名为“时纪流”。版本与 Android versionCode 统一读取 `app/frontend/mobile/app.json`；发布时仍需核对服务端版本信息与实际安装包。深链 scheme 为 `chronoflow`。

旧包名 `com.chronoflow.app` 是历史身份。不同 application ID 的安装包不能按同一应用覆盖升级；迁移或商店上架方案需结合真实商店记录与签名信息确认。

## 备案号（务必区分）

同一主体的三类备案号含义不同，**构建脚本只接受 App 备案号**：

| 类型 | 值 | 用途 |
| --- | --- | --- |
| 主体备案号 | `浙ICP备2026042211号` | 主体标识，不单独用于页面展示 |
| 网站备案号 | `浙ICP备2026042211号-1` | `chronocloud.top` 网站页脚（`admin/public/*.html`） |
| **App 备案号** | **`浙ICP备2026042211号-2A`** | **App 内展示 + `EXPO_PUBLIC_APP_FILING_NUMBER`** |

`build-tencent-apk.sh` 会校验该值：必须包含 `ICP备`、不含占位符 `X`、且以 `号-<数字>A` 结尾。写入错误的（例如把 `-1` 网站号填进去）会被直接拒绝。备案信息可在阿里云 ICP 备案控制台的「App」页签核对。

## Android 发布步骤

1. 确认最终代码、应用权限、服务地址、图标、法律页面和发布环境；完成 [开发与测试](development.md) 中的检查，并在目标设备验证登录和核心功能。
2. 配置与目标包名匹配且已核实的 `EXPO_PUBLIC_APP_FILING_NUMBER`（见上表）、HTTPS `EXPO_PUBLIC_API_URL` 以及需要的地图和 AI 开关。这些值写在 `app/frontend/mobile/.env.production`，构建时由 Expo 读取。
3. 安全提供签名 keystore 和 `CHRONOFLOW_ANDROID_KEYSTORE`、`CHRONOFLOW_ANDROID_KEYSTORE_PASSWORD`、`CHRONOFLOW_ANDROID_KEY_ALIAS`、`CHRONOFLOW_ANDROID_KEY_PASSWORD`。脚本默认从仓库外的 `~/.config/chronoflow/android-upload.env` 读取，可通过 `CHRONOFLOW_ANDROID_CREDENTIALS` 指定受控配置文件。不要提交 keystore 或密码。
4. 从 `app/frontend/mobile` 执行 `./scripts/build-tencent-apk.sh`。该脚本执行 Expo Android prebuild 和 Gradle `assembleRelease`；Gradle 默认禁用并行项目构建、最多使用 2 个 worker，堆上限 1 GB。可通过 `CHRONOFLOW_GRADLE_WORKERS`、`CHRONOFLOW_GRADLE_JVM_ARGS` 和 `CHRONOFLOW_CMAKE_JOBS` 调整；原生编译及其他进程仍会额外消耗资源，构建前应评估设备余量。生成路径为 `android/app/build/outputs/apk/release/app-release.apk`。首次或 `prebuild` 后全量编译约 15 分钟，之后增量构建明显更快。

   Windows 本地构建若在 Ninja `mkdir` 阶段报长路径错误，expo 插件默认注入的 `CMAKE_OBJECT_PATH_MAX=1024` 高于 AGP 自带 Ninja 的实际能力。可在 `android/gradle.properties` 临时加入 `expo.android.cmakeObjectPathMax=200`；必要时再加 `android.cmakeVersion=4.1.2`（需先用 sdkmanager 安装该 CMake）。`prebuild` 会重写 `gradle.properties`，每次 prebuild 后需重新添加。
5. 对最终 APK 校验 application ID、versionCode、签名、权限、API 地址和安装升级路径，在模拟器与真实设备测试。发布前以商店实际登记的签名为准；历史记录中旧上架包与本地上传密钥指纹不一致，不能假定可直接覆盖更新。
6. 只有实际完成上传、分发和服务端发布后，才将版本标记为已发布。商店主体、账号、截图、审核材料和与新包名对应的备案信息须在相应后台重新核验。

当前配置中的高德、证书、商店和服务器值属于环境数据；不要用示例占位符发布。

## 本机安装与验证

**Release 包不需要 Metro**：JS bundle 已打进 APK，可在断网或未启动 Metro 的情况下独立运行。这也是验收和演示的推荐方式。

```bash
# 安装（模拟器/真机已连接 adb）
adb install -r app/frontend/mobile/android/app/build/outputs/apk/release/app-release.apk
```

若提示 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`（附加信息常见 `signatures do not match` 或版本降级），**先不要卸载**。该错误表示设备上已安装包的包名或签名与待安装包不一致，可能来自 debug 包、不同 release keystore、历史上架包或包名变更，不能直接推断为“设备上是 debug 包”。

按顺序核对：

```bash
# 1. 设备上的包名（是否存在历史包名 com.chronoflow.app）
adb shell pm list packages | grep -i chrono

# 2. 待安装包与设备上已安装包的签名证书
apksigner verify --print-certs app/frontend/mobile/android/app/build/outputs/apk/release/app-release.apk
adb shell pm path com.chronocloud.chronoflow
adb pull /data/app/<实际路径>/base.apk /tmp/installed-base.apk
apksigner verify --print-certs /tmp/installed-base.apk
```

- **包名不同**（例如设备上是 `com.chronoflow.app`）：两个 application ID 是不同应用，不能覆盖升级，需要单独的迁移方案。
- **签名相同**：检查 `versionCode` 是否低于已安装版本；这属于版本配置问题，不应卸载覆盖。
- **签名不同且需要保留本地数据**：必须先确认备份或升级路径。当前版本不提供 App 内数据导出；日程、待办等已在服务端的部分无需本地备份，本地未同步的偏好、提醒和登录状态需要先记录可恢复方式，或由产品确认可以丢弃。
- **确认无法保留时**才卸载重装：

```bash
adb uninstall com.chronocloud.chronoflow   # 会删除该 App 的本地数据，且无法恢复
adb install app/frontend/mobile/android/app/build/outputs/apk/release/app-release.apk
```

卸载只删除设备上的本地数据，不会删除服务端账户和数据；重新安装后需要重新登录。不要在不了解本地数据影响时按报错文案直接卸载。

快速自检：

```bash
adb shell dumpsys package com.chronocloud.chronoflow | grep -E "versionName|DEBUGGABLE"
# 无 DEBUGGABLE 输出 = 确认是 release 包
adb logcat -d | grep -E "FATAL EXCEPTION|ReactNativeJS.*Error"   # 应为空
```

## 桌面组件

本版本新增 Android 与 iOS 桌面组件，属于原生模块变更，必须重新构建安装包，不能走 OTA。

- Android：构建后可在「我的 → 设置 → 添加桌面组件」请求添加，或长按桌面 → 小组件 → 时纪流；组件默认 4×2，顶部「日程 / 待办」标签切换，每类最多 3 条并均分高度，超出时底栏显示「还有 N 项」。验证标签切换、日程/待办显示、组件上勾选时立即打勾并从组件移除、App 打开后服务器状态更新、退出登录后组件清空。勾选由原生 RemoteViews 处理，不依赖 headless JS；App 未打开时动作先进入本地队列，下次启动/前台补发 PATCH。
- iOS：需要 `expo-widgets` 生成的 WidgetKit 扩展、App Group `group.com.chronocloud.chronoflow` 和扩展 bundle ID，必须通过 EAS/Apple Developer 构建；Windows 本地无法构建。验证组件显示、标签切换、勾选后 App 打开时补同步、`getTimeline()` 的 `pendingSync` 能正确清空。
- 桌面组件冷启动依赖 `expo-splash-screen` 的 `SplashScreenManager`；本版本已补装该模块。`RemoteViews` 布局不得使用 `<View>`，分隔线需用 `TextView`，否则整张组件显示空白。
- 版本：当前 `app.json` 为 1.0.12 / versionCode 32 / buildNumber 10（含下面的系统日历同步）；发布 APK 后同步更新 `app_version.json`。

## 系统日历同步

本版本新增 `expo-calendar` 原生模块，必须重新构建安装包，不能走 OTA。

- 设置入口：「我的 → 设置 → 同步到系统日历」。开启时请求日历权限，并创建本地专用日历「时纪流」；同步范围为最近 30 天至未来 180 天，每条日程的开始时间与结束时间相同。
- 验证：授予/拒绝日历权限、系统设置中撤销权限后的提示；重复日程的跳过日期不写入；修改标题/时间/地点/备注后系统日历增量更新；删除日程后对应系统事件消失；关闭同步与退出登录后专用日历被删除；切换账号不残留上一账号日程。
- Android 日历实现因厂商（尤其 vivo/OPPO/小米）可能使用不同本地账户；若创建本地日历失败，需记录机型与错误并评估改为写入用户选择的日历。
- iOS 需要 `NSCalendarsFullAccessUsageDescription`（由配置插件生成）；在 iOS 17+ 上验证完整日历权限、系统日历被用户删除后自动重建，以及 EAS 构建。

## 系统分享截图

本版本新增 Android 与 iOS 分享入口，属于原生模块变更，必须重新构建安装包。iOS 使用 `expo-share-intent`（`disableAndroid: true`），Android 继续使用自有 `ShareActivity`。

- 系统截屏后点分享，分享面板中会出现「时纪流」；其他应用通过 `ACTION_SEND` 分享 `image/*` 时也会出现。
- 选择后 App 让用户选择「新建日程 / 新建待办」，截图作为附件上传到对应编辑界面；图片来源限定为应用缓存中的 `file://` 图片，单张超过 15 MB 拒绝。
- 验证：真实截屏分享、从相册/文件管理器分享图片、未登录时分享后登录仍能收到、取消分享、上传失败提示、退出登录后不残留待处理图片。
- iOS：由 `expo-share-intent` 生成 Share Extension，仅激活图片分享；必须用 EAS/Apple Developer 构建。验证截屏分享 → 新建日程/待办 → 附件上传，以及未登录、取消和超过 15 MB 的场景。

## 应用内更新

Android 客户端查询 Java 的 `GET /app/version?platform=android`；下载受 HTTPS 域名与路径限制，并校验大小和 SHA-256，最后由系统安装器处理。发布时先构建和验证签名 APK，将文件放到可访问的更新地址，再更新 `app/backend/java/src/main/resources/app_version.json` 并部署 Java；保留旧包用于回滚。验证下载、暂停、恢复、进程中断、校验失败和安装权限。当前工作区的 `app_version.json` 使用 `PENDING_BUILD` 和零大小作为占位值，客户端会拒绝该更新信息；只有取得最终 APK 的真实摘要与大小后才能配置发布。Expo OTA 当前未启用。

## 发布材料和已知待核实项

历史资料中记录过网站与 APP 备案、开发者主体以及腾讯应用宝信息；正式提交时以主管平台、营业执照原件与商店后台信息为准。特别核对新包名对应的 APP 备案、旧新包签名与升级路径、儿童相关流程、真实设备权限和第三方服务披露。隐私政策、用户协议及儿童规则页面以仓库 `app/frontend/admin/public/` 和线上实际部署内容为准，页脚备案号需与上表一致。
