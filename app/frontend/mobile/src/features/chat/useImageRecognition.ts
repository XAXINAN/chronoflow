import { useEffect, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import type { DraftKind, ImageSource, RecognizedDraft } from './ImageDraftScreen';
import { recognizeImageBase64 } from './imageRecognition';

type Result = { kind: DraftKind; items: RecognizedDraft[] };
type Status = 'idle' | 'selecting' | 'recognizing' | 'complete' | 'error';

export function useImageRecognition(token: string | null) {
  const [status, setStatus] = useState<Status>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const pending = useRef(false);

  function reset() {
    generation.current++; controller.current?.abort(); controller.current = null; pending.current = false;
    setStatus('idle'); setElapsed(0); setResult(null); setError('');
  }
  useEffect(() => { reset(); return () => { generation.current++; controller.current?.abort(); }; }, [token]);
  useEffect(() => {
    if (status !== 'recognizing') return;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [status]);

  async function start(kind: DraftKind, source: ImageSource) {
    if (!token || pending.current) return;
    const id = ++generation.current;
    pending.current = true; setStatus('selecting'); setResult(null); setError('');
    try {
      const permission = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error(source === 'camera' ? '请允许使用相机后拍照。' : '请允许访问相册后选择图片。');
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 0.4, base64: true, exif: false, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible };
      const picked = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (generation.current !== id) return;
      if (picked.canceled) { setStatus('idle'); return; }
      const image = picked.assets[0];
      if (!image.base64) throw new Error('没有读取到图片内容，请重试。');
      const abort = new AbortController(); controller.current = abort;
      setElapsed(0); setStatus('recognizing');
      const items = await recognizeImageBase64(token, kind, image.base64, abort.signal);
      if (generation.current !== id) return;
      setResult({ kind, items }); setStatus('complete');
    } catch (e) {
      if (generation.current !== id) return;
      setError(e instanceof Error ? e.message : '图片识别失败，请重试。'); setStatus('error');
    } finally {
      if (generation.current === id) { pending.current = false; controller.current = null; }
    }
  }
  return { status, elapsed, result, error, start, reset };
}
