import { useEffect, useRef, useState } from 'react';
import { AudioModule } from 'expo-audio';
import { API_URL } from '../../shared/services/api';
import { getNativeModule, isAndroid, subscribeVoiceStreamChunk, subscribeVoiceStreamError } from '../../shared/native/reactNative';
import { MAX_VOICE_RECORDING_SECONDS } from './voice';
import { VoiceStreamSession } from './voiceStreamSession';

export type RealtimeVoicePhase = 'idle' | 'connecting' | 'recording' | 'finishing';
type NativeVoice = ReturnType<typeof nativeVoice>;
function nativeVoice() {
  return getNativeModule('ChronoflowVoiceStream');
}

type Options = { token: string | null; onFinal: (text: string) => void; onError: (message: string) => void };

/** Hold-to-talk recording relayed to the optional DashScope partial-result WebSocket. */
export function useRealtimeVoice({ token, onFinal, onError }: Options) {
  const [phase, setPhase] = useState<RealtimeVoicePhase>('idle');
  const [transcript, setTranscript] = useState('');
  const [level, setLevel] = useState(0);
  const phaseRef = useRef<RealtimeVoicePhase>('idle');
  const sessionRef = useRef<VoiceStreamSession | null>(null);
  const releaseRef = useRef<'finish' | 'cancel' | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const onFinalRef = useRef(onFinal);
  const onErrorRef = useRef(onError);
  onFinalRef.current = onFinal;
  onErrorRef.current = onError;

  function clearTimer() {
    if (timerRef.current !== null) { clearTimeout(timerRef.current); timerRef.current = null; }
  }

  function reset() {
    clearTimer();
    sessionRef.current = null;
    releaseRef.current = null;
    phaseRef.current = 'idle';
    setPhase('idle');
    setTranscript('');
    setLevel(0);
  }

  function failActive(message: string) {
    clearTimer();
    const session = sessionRef.current;
    sessionRef.current = null;
    session?.cancel();
    const native = nativeVoice();
    if (native) void native.cancel().catch(() => {});
    if (!alive.current) return;
    phaseRef.current = 'idle';
    setPhase('idle');
    setTranscript('');
    setLevel(0);
    onErrorRef.current(message);
  }

  useEffect(() => {
    alive.current = true;
    if (!isAndroid()) return () => { alive.current = false; };
    const native = nativeVoice();
    if (!native) return () => { alive.current = false; };
    const unsubscribeChunk = subscribeVoiceStreamChunk(event => {
      if (phaseRef.current !== 'recording') return;
      sessionRef.current?.sendAudio(event.data);
      setLevel(event.level);
    });
    const unsubscribeError = subscribeVoiceStreamError(message => {
      if (phaseRef.current === 'recording' || phaseRef.current === 'finishing') failActive(message);
    });
    return () => {
      alive.current = false;
      unsubscribeChunk(); unsubscribeError();
      clearTimer();
      sessionRef.current?.cancel();
      void native.cancel().catch(() => {});
    };
  }, []);

  async function start(): Promise<void> {
    if (phaseRef.current !== 'idle') return;
    if (!token) { onErrorRef.current('请先登录后再使用语音输入'); return; }
    const native = nativeVoice();
    if (!isAndroid() || !native) { onErrorRef.current('当前安装包不支持实时语音输入，请使用最新的 Android 安装包'); return; }
    phaseRef.current = 'connecting';
    releaseRef.current = null;
    setPhase('connecting');
    setTranscript('');
    setLevel(0);
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) { reset(); onErrorRef.current('请在系统设置中允许麦克风权限，也可以直接输入文字'); return; }
      if (phaseRef.current !== 'connecting') return;
      const session = new VoiceStreamSession(token, {
        onPartial: text => { if (alive.current && phaseRef.current === 'recording') setTranscript(text); },
        onFinal: () => {},
        onError: message => failActive(message),
      });
      sessionRef.current = session;
      await session.connect(API_URL);
      if (phaseRef.current !== 'connecting' || sessionRef.current !== session) return;
      if (releaseRef.current === 'cancel') { session.cancel(); reset(); return; }
      await native.start();
      if (phaseRef.current !== 'connecting' || sessionRef.current !== session) return;
      phaseRef.current = 'recording';
      setPhase('recording');
      timerRef.current = setTimeout(() => {
        if (phaseRef.current === 'recording') { phaseRef.current = 'finishing'; setPhase('finishing'); void complete(false); }
      }, MAX_VOICE_RECORDING_SECONDS * 1000);
      if (releaseRef.current === 'cancel') { await finish(true); return; }
      if (releaseRef.current === 'finish') { await finish(false); }
    } catch (error) {
      if (sessionRef.current) failActive(error instanceof Error ? error.message : '语音识别失败，请重试');
      else { reset(); onErrorRef.current(error instanceof Error ? error.message : '无法开始录音，请重试'); }
    }
  }

  function finish(cancel = false): void {
    releaseRef.current = null;
    if (phaseRef.current === 'connecting') { releaseRef.current = cancel ? 'cancel' : 'finish'; return; }
    if (phaseRef.current !== 'recording') return;
    phaseRef.current = 'finishing';
    setPhase('finishing');
    void complete(cancel);
  }

  async function complete(cancel: boolean): Promise<void> {
    clearTimer();
    const session = sessionRef.current;
    const native = nativeVoice();
    if (!session || !native) { reset(); return; }
    try {
      await native.stop();
      if (cancel) { session.cancel(); reset(); return; }
      const text = (await session.finish()).trim();
      if (!alive.current) return;
      if (!text) { failActive('没有听清语音，请靠近麦克风后重试，也可以直接输入文字'); return; }
      setTranscript('');
      phaseRef.current = 'idle'; setPhase('idle'); setLevel(0); sessionRef.current = null; clearTimer();
      onFinalRef.current(text);
    } catch (error) {
      if (alive.current) failActive(error instanceof Error ? error.message : '语音识别失败，请稍后重试');
    }
  }

  return { phase, transcript, level, start, finish, cancel: () => { if (phaseRef.current === 'recording' || phaseRef.current === 'connecting') finish(true); } };
}
