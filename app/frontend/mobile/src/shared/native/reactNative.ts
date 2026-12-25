import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import { resolveNativeModule } from './contracts';
import type { NativeModuleMap, VoiceStreamChunk } from './contracts';
import { VOICE_STREAM_CHUNK_EVENT, VOICE_STREAM_ERROR_EVENT, parseVoiceStreamChunk } from './contracts';

/**
 * 全 App 唯一的 NativeModules / DeviceEventEmitter 访问点。
 *
 * 业务代码通过 shared/native 的类型与解码器读取原生能力，不再直接 import
 * react-native 的 NativeModules；这样原生模块改名、缺失或换实现时只有一个改动面。
 */

export function isAndroid(): boolean {
  return Platform.OS === 'android';
}

export function isIos(): boolean {
  return Platform.OS === 'ios';
}

export function getNativeModule<K extends keyof NativeModuleMap>(name: K): NativeModuleMap[K] | null {
  return resolveNativeModule(NativeModules as Readonly<Record<string, unknown>>, name);
}

/** 订阅原生广播事件；调用方负责在卸载时调用返回的取消函数。 */
export function subscribeNativeEvent(event: string, listener: () => void): () => void {
  const subscription = DeviceEventEmitter.addListener(event, listener);
  return () => subscription.remove();
}

/** 订阅实时语音 PCM 块；损坏的事件直接忽略。 */
export function subscribeVoiceStreamChunk(listener: (chunk: VoiceStreamChunk) => void): () => void {
  const subscription = DeviceEventEmitter.addListener(VOICE_STREAM_CHUNK_EVENT, (value: unknown) => {
    const chunk = parseVoiceStreamChunk(value);
    if (chunk) listener(chunk);
  });
  return () => subscription.remove();
}

export function subscribeVoiceStreamError(listener: (message: string) => void): () => void {
  const subscription = DeviceEventEmitter.addListener(VOICE_STREAM_ERROR_EVENT, (value: unknown) => {
    const message = value && typeof value === 'object' ? (value as Record<string, unknown>).message : undefined;
    listener(typeof message === 'string' && message ? message : '录音失败，请重试');
  });
  return () => subscription.remove();
}
