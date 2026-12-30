import React, { memo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import DatePicker from 'react-native-date-picker';
import { accent, ink, line, surface } from '../../shared/styles/theme';

type Props = {
  visible: boolean;
  value: Date;
  title: string;
  mode: 'date' | 'time' | 'datetime';
  minimumDate?: Date;
  onChange: (value: Date) => void;
  onCancel: () => void;
  onConfirm: () => void;
  onClear?: () => void;
};

export const GroupDateTimePickerSheet = memo(function GroupDateTimePickerSheet({ visible, value, title, mode, minimumDate, onChange, onCancel, onConfirm, onClear }: Props) {
  const { width } = useWindowDimensions();
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityRole="button" accessibilityLabel="关闭时间选择器" />
      <View style={styles.sheet}>
        <Text style={styles.title}>{title}</Text>
        {visible && <DatePicker
          date={value}
          mode={mode}
          locale="zh"
          is24hourSource="locale"
          minimumDate={minimumDate}
          dividerColor="#d0d0ce"
          onDateChange={onChange}
          style={{ width: Math.min(width - 72, 430), height: mode === 'datetime' ? 310 : 210, alignSelf: 'center' }}
        />}
        <View style={styles.actions}>
          <Pressable onPress={onCancel} style={styles.cancel} accessibilityRole="button"><Text style={styles.cancelText}>取消</Text></Pressable>
          {onClear && <Pressable onPress={onClear} style={styles.clear} accessibilityRole="button" accessibilityLabel="清除时间"><Text style={styles.clearText}>清除</Text></Pressable>}
          <Pressable onPress={onConfirm} style={styles.confirm} accessibilityRole="button"><Text style={styles.confirmText}>确定</Text></Pressable>
        </View>
      </View>
    </View>
  </Modal>;
});

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 22, backgroundColor: 'rgba(0,0,0,0.36)' },
  sheet: { backgroundColor: surface, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 18 },
  title: { color: ink, fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 6 },
  actions: { flexDirection: 'row', gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: line },
  cancel: { flex: 1, minHeight: 46, borderRadius: 11, backgroundColor: '#f2f2f1', alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: ink, fontSize: 14, fontWeight: '700' },
  clear: { flex: 1, minHeight: 46, borderRadius: 11, backgroundColor: '#f2f2f1', alignItems: 'center', justifyContent: 'center' },
  clearText: { color: '#d43838', fontSize: 14, fontWeight: '700' },
  confirm: { flex: 1, minHeight: 46, borderRadius: 11, backgroundColor: accent, alignItems: 'center', justifyContent: 'center' },
  confirmText: { color: 'white', fontSize: 14, fontWeight: '700' },
});
