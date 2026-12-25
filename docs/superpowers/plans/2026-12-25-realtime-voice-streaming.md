# Realtime Voice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 快速录入按住说话时实时显示文字，松手结束，上滑取消。
**Architecture:** `AudioRecord` 原生 PCM 采集 → RN WebSocket → FastAPI 中继 → DashScope paraformer-realtime-v2；同一公告/快速录入界面显示实时文本。
**Tech Stack:** React Native 0.88 / Expo 58、Android Java AudioRecord、FastAPI WebSocket、websockets、DashScope realtime ASR。
**Spec:** docs/superpowers/specs/2026-12-25-realtime-voice-streaming-design.md

## Tasks
- [ ] Task 1: Add backend authenticated WebSocket relay `/ai/voice/stream` with partial/final/error events and size limits, plus unit tests.
- [ ] Task 2: Enable nginx WebSocket upgrade for `/api/ai/` and verify handshake.
- [ ] Task 3: Add Android AudioRecord React Native module (`ChronoflowVoiceStream`) via prebuild plugin; emit 100ms PCM chunks and volume.
- [ ] Task 4: Add JS streaming session/hook and QuickEntry hold-to-talk UI with live provisional transcript, slide-up cancel, max60s and error recovery; add pure tests.
- [ ] Task 5: Build 0.0.1/versionCode1, deploy backend/AI/nginx/pages, publish announcement, verify live, install emulator, push GitHub.
