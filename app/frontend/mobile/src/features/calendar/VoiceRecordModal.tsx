import React, { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { AudioModule, RecordingPresets, useAudioRecorder } from 'expo-audio';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { styles } from '../../shared/styles/appStyles';

type Props = {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onDone: (uri: string, name: string, type: string) => void;
};

export function VoiceRecordModal({ visible, busy, onClose, onDone }: Props) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!recording) return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds(value => value + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  async function start() {
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) { setError('需要麦克风权限才能录音。'); return; }
      setError('');
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
    } catch { setError('无法开始录音，请重试。'); }
  }

  async function stop() {
    try {
      await recorder.stop();
      setRecording(false);
      if (recorder.uri) onDone(recorder.uri, 'voice.m4a', 'audio/m4a');
      else setError('录音失败，请重试。');
    } catch { setRecording(false); setError('录音失败，请重试。'); }
  }

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={busy ? () => {} : onClose}>
      <View style={styles.promptBackdrop}>
        <View style={styles.promptCard}>
          <Text style={styles.promptTitle}>{recording ? '录音中…' : '录音识别'}</Text>
          <Text style={[styles.promptBody, { color: '#777777' }]}>{recording ? `${mm}:${ss}` : '录下包含日程的语音，识别后导入日历。'}</Text>
          {!!error && <Text style={{ color: '#c93b32', marginTop: 8 }}>{error}</Text>}
          <View style={{ alignItems: 'center', marginTop: 20 }}>
            <Pressable
              onPress={recording ? stop : start}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={recording ? '停止录音' : '开始录音'}
              style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: recording ? '#c93b32' : '#242424', alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : 1 }}
            >
              <MaterialDesignIcons name={recording ? 'stop' : 'microphone'} size={28} color="#ffffff" />
            </Pressable>
            <Text style={{ marginTop: 10, color: '#777777', fontSize: 13 }}>{busy ? '识别中…' : recording ? '点击停止并识别' : '点击开始录音'}</Text>
          </View>
          <View style={styles.promptActions}>
            <Pressable style={styles.promptSecondary} onPress={onClose} disabled={busy}>
              <Text style={styles.promptSecondaryText}>取消</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
