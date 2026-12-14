import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { accent, ink, line, muted, paper } from '../../shared/styles/theme';
import type { DraftKind, ImageSource } from './ImageDraftScreen';

type Props = { visible: boolean; onClose: () => void; onSelect: (kind: DraftKind, source: ImageSource) => void };

export function ImageDraftChoice({ visible, onClose, onSelect }: Props) {
  const [kind, setKind] = useState<DraftKind | null>(null);
  function close() { setKind(null); onClose(); }
  function select(source: ImageSource) { if (kind) { const selected = kind; close(); onSelect(selected, source); } }
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
    <View style={styles.backdrop}><Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="关闭" />
      <View style={styles.card} accessibilityViewIsModal>
        <View style={styles.header}><View style={styles.icon}><MaterialDesignIcons name={kind ? 'image-outline' : 'creation'} size={23} color={accent} /></View><Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="关闭"><MaterialDesignIcons name="close" size={22} color={muted} /></Pressable></View>
        <Text style={styles.title}>{kind ? '图片从哪里来？' : '让纪灵帮你整理'}</Text>
        <View style={{ height: 18 }} />
        {kind ? <>
          <Choice icon="camera-outline" title="拍照" onPress={() => select('camera')} />
          <Choice icon="image-outline" title="从相册选择" onPress={() => select('library')} />
          <Pressable onPress={() => setKind(null)} accessibilityRole="button" style={styles.back}><Text style={styles.backText}>返回上一步</Text></Pressable>
        </> : <>
          <Choice icon="calendar-blank-outline" title="添加日程" onPress={() => setKind('event')} />
          <Choice icon="checkbox-marked-circle-outline" title="添加待办" onPress={() => setKind('todo')} />
        </>}
      </View>
    </View>
  </Modal>;
}
function Choice({ icon, title, onPress }: { icon: 'camera-outline' | 'image-outline' | 'calendar-blank-outline' | 'checkbox-marked-circle-outline'; title: string; onPress: () => void }) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={styles.option}>
    <View style={styles.optionIcon}><MaterialDesignIcons name={icon} size={22} color={ink} /></View><View style={styles.optionText}><Text style={styles.optionTitle}>{title}</Text></View><MaterialDesignIcons name="chevron-right" size={21} color={muted} />
  </Pressable>;
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, backgroundColor: 'rgba(0,0,0,0.38)' },
  card: { backgroundColor: '#fff', borderRadius: 22, padding: 22 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: paper, alignItems: 'center', justifyContent: 'center' },
  title: { color: ink, fontSize: 20, fontWeight: '700' }, subtitle: { color: muted, fontSize: 13, marginTop: 7, marginBottom: 18 },
  option: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: line, borderRadius: 14, padding: 13, marginBottom: 10 },
  optionIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: paper, alignItems: 'center', justifyContent: 'center' },
  optionText: { flex: 1, marginLeft: 12 }, optionTitle: { fontSize: 15, fontWeight: '600', color: ink }, optionDetail: { fontSize: 12, color: muted, marginTop: 3 },
  back: { alignSelf: 'center', padding: 9 }, backText: { color: muted, fontSize: 13 },
});
