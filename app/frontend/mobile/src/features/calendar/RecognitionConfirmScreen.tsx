import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { Place, RecognitionDraft } from './recognition';
import { styles } from '../../shared/styles/appStyles';

type Props = {
  phase: 'recognizing' | 'confirm';
  drafts: RecognitionDraft[];
  places: (Place | null)[];
  selected: Set<number>;
  saving: boolean;
  onToggle: (index: number) => void;
  onPickPlace: (index: number) => void;
  onCancel: () => void;
  onSave: () => void;
};

export function RecognitionConfirmScreen({ phase, drafts, places, selected, saving, onToggle, onPickPlace, onCancel, onSave }: Props) {
  const canSave = phase === 'confirm' && selected.size > 0;
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.formHeader}>
        <Pressable disabled={saving} onPress={onCancel} accessibilityRole="button"><Text style={styles.closeText}>取消</Text></Pressable>
        <Text style={styles.formTitle}>识别结果</Text>
        <Pressable disabled={saving || !canSave} onPress={onSave} accessibilityRole="button">
          <Text style={styles.saveText}>{saving ? '保存中…' : `导入${phase === 'confirm' ? ` (${selected.size})` : ''}`}</Text>
        </Pressable>
      </View>
      {phase === 'recognizing' ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 16, color: '#777777', fontSize: 14 }}>正在识别…</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.formContent}>
          <Text style={styles.formLabel}>勾选要导入的日程，可点击地点精确选点</Text>
          {drafts.map((draft, index) => {
            const checked = selected.has(index);
            const picked = places[index];
            const date = new Date(draft.start_at);
            const placeText = picked
              ? `地点：${picked.name}`
              : draft.place_name
                ? `地点：${draft.place_name}（点击精确选点）`
                : '未识别到地点（点击选点）';
            return (
              <Pressable key={index} onPress={() => onToggle(index)} style={styles.eventCard} accessibilityRole="checkbox" accessibilityState={{ checked }}>
                <View style={[styles.checkbox, { marginRight: 12 }, checked && styles.checked]}>{checked && <MaterialDesignIcons name="check" size={15} color="#ffffff" />}</View>
                <View style={styles.eventRail} />
                <View style={styles.eventBody}>
                  <View style={styles.eventTop}>
                    <Text style={styles.eventTime}>{date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>
                    <Text style={styles.eventTag}>{picked ? '已选点' : draft.hasLocation ? '含地点' : '提醒'}</Text>
                  </View>
                  <Text style={styles.eventTitle}>{draft.title}</Text>
                  <Pressable onPress={() => onPickPlace(index)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }} accessibilityRole="button" accessibilityLabel={picked ? '重新选择地点' : '选择地点'}>
                    <MaterialDesignIcons name="map-marker-outline" size={14} color={picked ? '#315f9f' : '#888888'} />
                    <Text style={[styles.eventPlace, { color: picked ? '#315f9f' : '#888888' }]}>{placeText}</Text>
                  </Pressable>
                  {draft.notes ? <Text style={styles.eventPlace} numberOfLines={2}>{draft.notes}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
