import * as themeTokens from '../styles/theme';
import { surface } from '../styles/theme';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import DatePicker from 'react-native-date-picker';
import { accent, ink, line } from '../styles/theme';

type Target = 'startDate' | 'startTime' | 'endDate' | 'endTime' | 'recurrenceEnd';
type Props = { target: Target | null; value: Date; minimumDate?: Date; title?: string; onChange: (value: Date) => void; onCancel: () => void; onConfirm: () => void; onClear?: () => void };

export function DateTimePickerSheet({ target, value, minimumDate, title, onChange, onCancel, onConfirm, onClear }: Props) {
  const { width } = useWindowDimensions();
  return <Modal visible={target !== null} transparent animationType="fade" onRequestClose={onCancel}>
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="关闭选择器" accessibilityRole="button" />
      <View style={styles.sheet}>
        {!!title && <Text style={styles.title}>{title}</Text>}
        {target && <DatePicker date={value} mode={target === 'startTime' || target === 'endTime' ? 'time' : 'date'} locale="zh" is24hourSource="locale" minimumDate={target === 'recurrenceEnd' ? minimumDate : undefined} dividerColor={themeTokens.borderPicker} onDateChange={onChange} style={{ width: Math.min(width - 88, 430), height: 210, alignSelf: 'center' }} />}
        <View style={styles.actions}>
          <Pressable onPress={onCancel} style={styles.cancel} accessibilityRole="button"><Text style={styles.cancelText}>取消</Text></Pressable>
          {onClear && <Pressable onPress={onClear} style={styles.clear} accessibilityRole="button" accessibilityLabel="清除时间"><Text style={styles.clearText}>清除</Text></Pressable>}
          <Pressable onPress={onConfirm} style={styles.confirm} accessibilityRole="button"><Text style={styles.confirmText}>确定</Text></Pressable>
        </View>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, backgroundColor: 'rgba(0, 0, 0, 0.36)' },
  sheet: { backgroundColor: surface, borderRadius: 22, paddingHorizontal: 20, paddingVertical: 20 },
  title: { color: ink, fontSize: 16, fontWeight: '600', textAlign: 'center', marginBottom: 8 },
  actions: { flexDirection: 'row', gap: 12, paddingTop: 16, borderTopWidth: 1, borderTopColor: line },
  cancel: { flex: 1, minHeight: 48, borderRadius: 8, backgroundColor: themeTokens.surfaceAltSoft2, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: ink, fontSize: 14, fontWeight: '700' },
  clear: { flex: 1, minHeight: 48, borderRadius: 8, backgroundColor: themeTokens.surfaceAltSoft2, alignItems: 'center', justifyContent: 'center' },
  clearText: { color: themeTokens.dangerBright, fontSize: 14, fontWeight: '700' },
  confirm: { flex: 1, minHeight: 48, borderRadius: 8, backgroundColor: accent, alignItems: 'center', justifyContent: 'center' },
  confirmText: { color: 'white', fontSize: 14, fontWeight: '700' },
});
