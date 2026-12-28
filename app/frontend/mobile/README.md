# 移动端

React Native / Expo 移动端提供日程、待办和账户。Android 和 iOS 应用标识为 `com.chronocloud.chronoflow`，产品版本以 `app.json` 为准。

> 本文档引用仓库根目录的 `docs/`。导出或推送源码时必须同时包含 `docs/`、`scripts/` 与 `.github/`，否则以下链接在远端不可用；交付范围说明见 `docs/技术设计分析.md` 的「文档交付范围」。

- [架构与代码分层](../../../docs/技术设计分析.md)
- [本地开发和测试](../../../docs/技术需求说明.md)
- [技术需求说明](../../../docs/技术需求说明.md)
- [产品范围和验收](../../../docs/产品需求说明.md)

## 已知产品约束（实现相关）

- **日程提醒**：系统本地通知最多保留最近 60 条待触发提醒，因此应用只预排**未来 30 天内、最近 60 条**。打开应用、回到前台或点击任一条提醒时会重新对账补排（top-up）；长期不打开应用时，超出窗口的提醒不会被排定。预排被截断时应用会明确提示该限制。不要通过单纯增大数量绕过系统上限。
- **实名认证恢复**：未完成认证时显示“未认证”，可直接再次开始；服务端会替换此前未完成的认证记录。
- **实名认证 WebView**：只允许跳转到认证服务商（阿里云及 `render.antgroup.com`）域名、认证起始地址同源页面和配置的回跳地址；其它 HTTPS 站点会被阻止。若更换认证服务商或域名，需要同步修改 `src/features/profile/realNameUrl.ts` 的 allowlist。
- **隐私政策同意**：重新同意新版本时，本地立即生效，并调用 `POST /auth/consent` 同步服务端；失败会记录待提交版本，在启动和回到前台时重试。该端点的后端契约见 `src/features/auth/consent.ts` 注释。
- **列表分页**：`GET /events`、`GET /todos` 每页最多 500 条，响应体仍是数组，分页信息在 `X-Total-Count` / `X-Limit` / `X-Offset` / `X-Has-More`。移动端会按 `limit/offset` 拉完全部页（客户端安全上限 40 页 / 20,000 条），按服务端顺序合并并按 id 去重；达到上限仍 `X-Has-More` 时明确提示数据不完整。回到前台 60 秒内的数据视为新鲜，只补提醒、不重复全量拉取。
- **应用更新**：下载状态与版本元数据（URL / SHA-256 / 大小）绑定；版本更替后不会把旧安装包显示为可安装，原生安装前会再次校验哈希与大小。支持按已安装 APK 的精确摘要选择差量包；差量不可用或合成失败时自动下载完整包。旧客户端首次升级仍使用完整包。

## 群组系统推送（后台 / 锁屏）

群组远程推送已接入 Expo Push：移动端使用 `expo-notifications` 获取 Expo Push Token 并向 `/groups/push-devices` 注册，后端在群组站内通知落库后通过 Expo Push API 异步发送。真正发布前还需要在项目外部完成以下配置，仓库不保存任何真实凭据：

1. 在 Firebase 创建 Android 应用 `com.chronocloud.chronoflow`，下载 `google-services.json` 放到 `app/frontend/mobile/google-services.json`，或用环境变量 `GOOGLE_SERVICES_JSON` 指向该文件。
2. 如需 iOS 远程推送，把 `GoogleService-Info.plist` 放到 `app/frontend/mobile/`，或用 `GOOGLE_IOS_SERVICES_FILE` 指定路径；同时在 Apple Developer 和 Expo 项目配置 APNs 推送密钥。
3. 在 Expo 项目 `f72c5b79-c73a-428f-9580-8b83683a7993` 上传 FCM v1 与 APNs 凭据。发布构建可设置 `CHRONOFLOW_NOTIFICATION_MODE=production`，或使用 EAS 的 `production` profile。
4. 服务端保持 `GROUP_PUSH_ENABLED=true`；只有开启 Expo 增强推送安全时才需要填写 `EXPO_ACCESS_TOKEN`。

未放置 `google-services.json` 时仍可正常构建和使用应用内群组通知，但 Android 设备无法获取远程推送令牌，群设置页会提示“系统推送未开启”。`app.config.js` 只在检测到上述文件时才写入 `googleServicesFile`，避免空配置破坏本地构建。
