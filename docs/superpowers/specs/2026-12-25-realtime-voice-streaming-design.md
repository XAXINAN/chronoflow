# 实时语音识别设计

## 目标与交互
- 仅作用于「快速录入」的语音输入，不发送语音消息；文字追加到输入框供用户确认后识别。
- 按住语音输入开始：连接中 → 录音中（实时显示临时文字和音量）→ 松手结束并保留最终文字。
- 按住后上滑超过 80px 进入取消状态，松手丢弃本次识别；上滑后滑回仍可继续识别。
- 最长 60 秒；没有新音量的静音由用户松手/超时结束。失败可重试，原手输文字不丢失。

## 方案
保留 DashScope `paraformer-realtime-v2`。Android 原生 `AudioRecord` 以 16kHz、单声道、PCM16 采集，每约 100ms 通过 React Native 事件把 Base64 音频块与音量送到 JS。JS 用 WSS 连接 FastAPI `/ai/voice/stream`；首个消息发送 JWT 鉴权（不放 URL），后端中继到 DashScope WebSocket，并把 `result-generated` 的临时文本实时发回；收到 finish-task 的 `task-finished` 后发最终文本。Nginx `/api/ai/` 开启 WebSocket 升级。
旧 `/ai/voice/transcribe` 保留但新客户端不再使用；不依赖 Android 系统 SpeechRecognizer。

## 协议
客户端：`{type:"auth", token}` → 等待 `{type:"ready"}` → `{type:"audio", data:<base64>}`* → `{type:"finish"}` 或 `{type:"cancel"}`。
服务端：`{type:"ready", sample_rate:16000}`、`{type:"partial", text}`、`{type:"final", text}`、`{type:"error", code, message}`；鉴权失败关闭码 4401/4403。

## 约束
- 录音不含音频文件存储；取消/结束立即释放 AudioRecord 与 WebSocket。
- 单次 PCM 总量不超过 2MB（约60秒 16k/16bit）；拒绝非法 Base64、未知消息、空音频、超长。
- 只允许 HTTP 401 同一套身份校验语义；不允许匿名流；API 错误不泄露令牌。
- 新增原生模块仅在 Android 注入，不改变 iOS 回退（iOS 保持当前不提供此 UI 能力或显式不可用提示）。
- 新版本为应用初始版本之后的 `0.0.2 / versionCode 2`；法律版本保持 1.0。
