import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, LayoutAnimation, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import * as Notifications from 'expo-notifications';
import { useAppDialog } from '../../shared/components/AppDialog';
import { styles } from '../../shared/styles/appStyles';
import {
  batchSaveSchedules,
  FILE_SIZE_LIMIT,
  FILE_SIZE_LIMIT_LABEL,
  parseScheduleFile,
  pickScheduleFiles,
  type ParsedSchedule,
} from './fileImport';

type Props = {
  token: string | null;
  onBack: () => void;
  /** 保存成功后刷新日历数据。 */
  reload: (token: string) => Promise<void>;
};

type AddedFile = { id: number; name: string; status: 'parsing' | 'success' | 'failed'; error?: string };
type EditableItem = ParsedSchedule & { selected: boolean; uid: number; fileId: number; fileName: string };

/** 主题色：低饱和深蓝科技风。 */
const BLUE = '#1a6fd4';
const BLUE_TINT = '#eaf2fc';
const BLUE_TINT_STRONG = '#d8e7fa';
const SECTION_BG = '#f4f5f7';
const CARD_SHADOW = '#0000000f';
const WARN_BORDER = '#f0b35a';
const WARN_TINT = '#fff6ec';
const DANGER = '#c93b32';
const MUTED = '#8a8a8a';
const INK = '#222222';
const LINE = '#e7e7e5';

/** 本地把“2026-12-16 09:00”这类输入转成带本地时区的 ISO 串。 */
function toIsoInput(text: string): string | null {
  const normalized = text.trim().replace(/\s+/, 'T');
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return null;
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function formatForEdit(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * 时间输入框：用本地草稿态承载编辑过程中的文本，避免每次按键都做 ISO↔显示格式
 * 往返转换导致光标跳动/字符闪烁；仅在失焦时把草稿转成 ISO 提交给上层。
 */
function TimeField({ value, onCommit, placeholder }: {
  value: string | null;
  onCommit: (iso: string | null) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState(value ? formatForEdit(value) : '');
  useEffect(() => { setDraft(value ? formatForEdit(value) : ''); }, [value]);
  return (
    <TextInput
      value={draft}
      onChangeText={setDraft}
      onBlur={() => onCommit(draft.trim() ? toIsoInput(draft) : null)}
      placeholder={placeholder}
      placeholderTextColor={MUTED}
      style={editPanelStyles.input}
    />
  );
}

export function FileImportScreen({ token, onBack, reload }: Props) {
  const Alert = useAppDialog();
  const [files, setFiles] = useState<AddedFile[]>([]);
  const [items, setItems] = useState<EditableItem[]>([]);
  const [parsing, setParsing] = useState(false);
  const [filePanelOpen, setFilePanelOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [expandedUid, setExpandedUid] = useState<number | null>(null);
  const uidCounter = useRef(0);
  const fileIdCounter = useRef(0);

  const validItems = items.filter(item => !item.errors.length && item.start_at && item.title);
  const selectedCount = items.filter(item => item.selected).length;
  const allValidSelected = validItems.length > 0 && validItems.every(item => item.selected);

  function animate() {
    try { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); } catch { /* Android 偶发忽略 */ }
  }

  async function chooseFile() {
    if (!token || parsing) return;
    const pickedList = await pickScheduleFiles();
    if (!pickedList.length) return;
    // 单文件超限：整体提示并放弃本次（保留已选的合规文件供继续？这里直接放弃，简化交互）。
    const oversized = pickedList.find(f => f.size > FILE_SIZE_LIMIT);
    if (oversized) {
      Alert.alert('文件过大', `${oversized.name} 超过 ${FILE_SIZE_LIMIT_LABEL}，请移除后重选`);
      return;
    }
    setFilePanelOpen(true);
    setParsing(true);
    // 逐个解析：每个文件独立登记、独立成败，日程累加在列表后面。
    for (const picked of pickedList) {
      const fileId = ++fileIdCounter.current;
      setFiles(current => [...current, { id: fileId, name: picked.name, status: 'parsing' }]);
      try {
        const result = await parseScheduleFile(token, picked);
        const appended: EditableItem[] = result.items.map(item => ({
          ...item,
          selected: item.errors.length === 0,
          uid: ++uidCounter.current,
          fileId,
          fileName: picked.name,
        }));
        animate();
        setItems(current => [...current, ...appended]);
        setFiles(current => current.map(f => (f.id === fileId ? { ...f, status: 'success' } : f)));
      } catch (error) {
        const message = error instanceof Error ? error.message : '请稍后重试';
        setFiles(current => current.map(f => (f.id === fileId ? { ...f, status: 'failed', error: message } : f)));
      }
    }
    setParsing(false);
  }

  function removeFile(id: number) {
    const file = files.find(f => f.id === id);
    if (!file) return;
    const count = items.filter(i => i.fileId === id).length;
    Alert.alert(
      '移除文件',
      `移除「${file.name}」将同步删除其解析出的 ${count} 条日程，确定继续吗？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '移除',
          style: 'destructive',
          onPress: () => {
            animate();
            setFiles(current => current.filter(f => f.id !== id));
            setItems(current => current.filter(i => i.fileId !== id));
          },
        },
      ],
    );
  }

  function toggleSelect(uid: number) {
    const item = items.find(i => i.uid === uid);
    if (!item || item.errors.length) return;
    animate();
    setItems(current => current.map(i => (i.uid === uid ? { ...i, selected: !i.selected } : i)));
  }

  function toggleAll() {
    animate();
    if (allValidSelected) {
      setItems(current => current.map(i => (i.errors.length ? i : { ...i, selected: false })));
    } else {
      setItems(current => current.map(i => (i.errors.length ? i : { ...i, selected: true })));
    }
  }

  function clearAll() {
    if (!files.length && !items.length) return;
    Alert.alert('清空全部预览', '将移除所有已添加文件和解析出的日程，确定继续吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: () => {
          animate();
          setFiles([]);
          setItems([]);
          setExpandedUid(null);
        },
      },
    ]);
  }

  function deleteItem(uid: number) {
    Alert.alert('删除该日程', '确定从预览中删除这条日程吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          animate();
          setItems(current => current.filter(i => i.uid !== uid));
          if (expandedUid === uid) setExpandedUid(null);
        },
      },
    ]);
  }

  function updateItem(uid: number, patch: Partial<EditableItem>) {
    setItems(current => current.map(i => (i.uid === uid ? { ...i, ...patch } : i)));
  }

  function requestCancel() {
    if (!files.length && !items.length) { onBack(); return; }
    Alert.alert('放弃全部预览', '退出将丢弃当前所有文件和日程预览，确定吗？', [
      { text: '继续编辑', style: 'cancel' },
      { text: '放弃', style: 'destructive', onPress: onBack },
    ]);
  }

  async function save() {
    if (!token || saving) return;
    const chosen = items.filter(item => item.selected && !item.errors.length && item.start_at && item.title);
    if (!chosen.length) {
      Alert.alert('没有可保存的日程', '请至少勾选一条有效日程');
      return;
    }
    setSaving(true);
    try {
      const result = await batchSaveSchedules(token, chosen.map(item => ({
        title: item.title as string,
        start_at: item.start_at as string,
        end_at: item.end_at,
        place_name: item.place_name,
        notes: item.notes,
        recurrence: item.recurrence,
        reminder_minutes: item.reminder_minutes,
      })));
      const failures = result.failures.length ? `\n${result.failures.length} 条未保存` : '';
      // 有提醒的日程：先确保系统通知权限，否则 reload 时的 syncReminders 不会排程提醒。
      if (chosen.some(item => item.reminder_minutes != null && item.reminder_minutes > 0)) {
        const perm = await Notifications.getPermissionsAsync();
        if (!perm.granted) {
          const requested = await Notifications.requestPermissionsAsync().catch(() => null);
          if (requested && !requested.granted) {
            Alert.alert('提醒未开启', '日程已保存。允许系统通知后才能收到提醒，可在系统设置中开启。');
          }
        }
      }
      await reload(token);
      Alert.alert('导入完成', `成功创建 ${result.created} 条日程${failures}`, [
        { text: '完成', onPress: onBack },
      ]);
    } catch (error) {
      Alert.alert('保存失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#ffffff' }} behavior="padding">
      {/* 固定顶部导航栏 */}
      <View style={headerStyles.bar}>
        <Pressable onPress={requestCancel} hitSlop={12} accessibilityRole="button" accessibilityLabel="取消并退出">
          <Text style={headerStyles.cancelText}>取消</Text>
        </Pressable>
        <Text style={headerStyles.title}>文件导入日程</Text>
        <Pressable disabled={selectedCount === 0 || saving} onPress={save} hitSlop={12} accessibilityRole="button" accessibilityLabel={`保存 ${selectedCount} 条日程`}>
          <Text style={[headerStyles.saveText, (selectedCount === 0 || saving) && headerStyles.saveTextDisabled]}>
            {saving ? '保存中…' : `保存${selectedCount ? `(${selectedCount})` : ''}`}
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 56 }} keyboardShouldPersistTaps="handled">
        {/* 第一模块：文件操作卡片 */}
        <View style={moduleStyles.card}>
          <Text style={moduleStyles.hint}>支持 Excel / Word / PDF / 图片，可多选，单文件不超过 {FILE_SIZE_LIMIT_LABEL}</Text>
          <Pressable
            onPress={chooseFile}
            disabled={parsing}
            style={({ pressed }) => [moduleStyles.primaryButton, pressed && moduleStyles.primaryButtonPressed, parsing && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityLabel="添加文件"
          >
            {parsing ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <ActivityIndicator color="#ffffff" size="small" />
                <Text style={moduleStyles.primaryButtonText}>正在解析文件，请稍候…</Text>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <MaterialDesignIcons name="plus" size={18} color="#ffffff" />
                <Text style={moduleStyles.primaryButtonText}>添加文件</Text>
              </View>
            )}
          </Pressable>

          {files.length > 0 ? (
            <View style={moduleStyles.filePanel}>
              <Pressable
                onPress={() => setFilePanelOpen(v => !v)}
                style={moduleStyles.filePanelHeader}
                accessibilityRole="button"
                accessibilityLabel={filePanelOpen ? '收起文件列表' : '展开文件列表'}
              >
                <Text style={moduleStyles.filePanelTitle}>已添加文件（共 {files.length} 个）</Text>
                <MaterialDesignIcons name={filePanelOpen ? 'chevron-up' : 'chevron-down'} size={20} color={MUTED} />
              </Pressable>
              {filePanelOpen
                ? files.map(f => (
                    <View key={f.id} style={moduleStyles.fileRow}>
                      <MaterialDesignIcons name="file-document-outline" size={18} color={BLUE} />
                      <Text style={moduleStyles.fileName} numberOfLines={1}>{f.name}</Text>
                      {f.status === 'parsing' ? (
                        <Text style={[moduleStyles.fileStatus, { color: MUTED }]}>解析中…</Text>
                      ) : f.status === 'success' ? (
                        <Text style={[moduleStyles.fileStatus, { color: '#2f8f5b' }]}>✓ 解析成功</Text>
                      ) : (
                        <Pressable
                          onPress={() => Alert.alert('解析失败详情', f.error ?? '解析失败')}
                          accessibilityRole="button"
                          accessibilityLabel="查看解析失败详情"
                        >
                          <Text style={[moduleStyles.fileStatus, { color: DANGER }]}>✕ 解析失败</Text>
                        </Pressable>
                      )}
                      <Pressable
                        onPress={() => removeFile(f.id)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`移除文件 ${f.name}`}
                      >
                        <Text style={moduleStyles.removeText}>移除</Text>
                      </Pressable>
                    </View>
                  ))
                : null}
            </View>
          ) : null}
        </View>

        {/* 第二模块：快捷操作栏 */}
        {items.length > 0 ? (
          <View style={moduleStyles.quickBar}>
            <Pressable onPress={toggleAll} hitSlop={8} accessibilityRole="button" accessibilityLabel={allValidSelected ? '取消全选' : '全选'}>
              <Text style={moduleStyles.quickText}>{allValidSelected ? '取消全选' : '全选'}</Text>
            </Pressable>
            <Text style={moduleStyles.quickDivider}>｜</Text>
            <Pressable onPress={clearAll} hitSlop={8} accessibilityRole="button" accessibilityLabel="清空全部预览">
              <Text style={[moduleStyles.quickText, { color: DANGER }]}>清空全部预览</Text>
            </Pressable>
          </View>
        ) : null}

        {/* 第三模块：日程预览列表 */}
        {items.length === 0 ? (
          <View style={moduleStyles.emptyState}>
            <MaterialDesignIcons name="file-document-multiple-outline" size={48} color={LINE} />
            <Text style={moduleStyles.emptyTitle}>暂无日程预览</Text>
            <Text style={moduleStyles.emptySub}>点击上方【添加文件】上传日程文件，自动识别预览</Text>
          </View>
        ) : (
          <View style={{ marginTop: 12, gap: 12 }}>
            {items.map(item => {
              const invalid = item.errors.length > 0;
              const selected = item.selected;
              return (
                <View
                  key={item.uid}
                  style={[
                    cardStyles.card,
                    selected && cardStyles.cardSelected,
                    invalid && cardStyles.cardInvalid,
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                    <Pressable
                      onPress={() => toggleSelect(item.uid)}
                      disabled={invalid}
                      style={{ marginRight: 12, marginTop: 2 }}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                    >
                      <View style={[cardStyles.checkbox, selected && cardStyles.checkboxChecked, invalid && cardStyles.checkboxDisabled]}>
                        {selected ? <MaterialDesignIcons name="check" size={15} color="#ffffff" /> : null}
                      </View>
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <Text style={cardStyles.title} numberOfLines={2}>{item.title ?? '（未识别标题）'}</Text>
                      <View style={cardStyles.infoRow}>
                        <MaterialDesignIcons name="clock-outline" size={13} color={MUTED} />
                        <Text style={cardStyles.infoText}>
                          {item.start_at ? formatForEdit(item.start_at) : '开始时间未识别'}
                          {item.end_at ? ` ~ ${formatForEdit(item.end_at)}` : ''}
                        </Text>
                      </View>
                      {item.place_name ? (
                        <View style={cardStyles.infoRow}>
                          <MaterialDesignIcons name="map-marker-outline" size={13} color={MUTED} />
                          <Text style={cardStyles.infoText}>{item.place_name}</Text>
                        </View>
                      ) : null}
                      {item.reminder_minutes ? (
                        <View style={cardStyles.infoRow}>
                          <MaterialDesignIcons name="bell-outline" size={13} color={MUTED} />
                          <Text style={cardStyles.infoText}>提前 {item.reminder_minutes} 分钟提醒</Text>
                        </View>
                      ) : null}
                      {invalid ? (
                        <Text style={cardStyles.errorText}>{item.errors.join('；')}</Text>
                      ) : null}
                      <Text style={cardStyles.sourceText}>{item.fileName}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 4, marginTop: 2 }}>
                      <Pressable
                        onPress={() => setExpandedUid(expandedUid === item.uid ? null : item.uid)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={expandedUid === item.uid ? '收起编辑' : '编辑该条'}
                      >
                        <MaterialDesignIcons name={expandedUid === item.uid ? 'chevron-up' : 'pencil-outline'} size={18} color={MUTED} />
                      </Pressable>
                      <Pressable onPress={() => deleteItem(item.uid)} hitSlop={8} accessibilityRole="button" accessibilityLabel="删除该日程">
                        <MaterialDesignIcons name="trash-can-outline" size={18} color={DANGER} />
                      </Pressable>
                    </View>
                  </View>

                  {expandedUid === item.uid ? (
                    <View style={editPanelStyles.panel}>
                      <View style={editPanelStyles.field}>
                        <Text style={editPanelStyles.label}>标题</Text>
                        <TextInput
                          value={item.title ?? ''}
                          onChangeText={text => updateItem(item.uid, { title: text })}
                          placeholder="日程标题"
                          placeholderTextColor={MUTED}
                          style={editPanelStyles.input}
                        />
                      </View>
                      <View style={editPanelStyles.field}>
                        <Text style={editPanelStyles.label}>开始时间</Text>
                        <TimeField
                          value={item.start_at}
                          onCommit={iso => updateItem(item.uid, { start_at: iso })}
                          placeholder="2026-12-16 09:00"
                        />
                      </View>
                      <View style={editPanelStyles.field}>
                        <Text style={editPanelStyles.label}>结束时间（可选）</Text>
                        <TimeField
                          value={item.end_at}
                          onCommit={iso => updateItem(item.uid, { end_at: iso })}
                          placeholder="2026-12-16 10:00"
                        />
                      </View>
                      <View style={editPanelStyles.field}>
                        <Text style={editPanelStyles.label}>地点</Text>
                        <TextInput
                          value={item.place_name ?? ''}
                          onChangeText={text => updateItem(item.uid, { place_name: text })}
                          placeholder="教室 / 会议室"
                          placeholderTextColor={MUTED}
                          style={editPanelStyles.input}
                        />
                      </View>
                      <View style={editPanelStyles.field}>
                        <Text style={editPanelStyles.label}>提前提醒（可选）</Text>
                        <View style={editPanelStyles.row}>
                          <TextInput
                            value={item.reminder_minutes ? String(item.reminder_minutes) : ''}
                            onChangeText={text => {
                              const trimmed = text.trim();
                              if (trimmed === '') { updateItem(item.uid, { reminder_minutes: null }); return; }
                              const n = parseInt(trimmed, 10);
                              if (Number.isNaN(n)) return;
                              updateItem(item.uid, { reminder_minutes: Math.max(0, Math.min(525600, n)) });
                            }}
                            keyboardType="number-pad"
                            placeholder="如 30"
                            placeholderTextColor={MUTED}
                            style={[editPanelStyles.input, { flex: 1 }]}
                          />
                          <Text style={editPanelStyles.suffix}>分钟前</Text>
                        </View>
                      </View>
                      <Pressable
                        style={editPanelStyles.saveButton}
                        onPress={() => { Keyboard.dismiss(); setExpandedUid(null); }}
                        accessibilityRole="button"
                        accessibilityLabel="保存该条编辑"
                      >
                        <Text style={editPanelStyles.saveButtonText}>保存</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}
            <Text style={moduleStyles.footerHint}>所有日程仅预览，点击右上角保存才会正式创建</Text>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const headerStyles = StyleSheet.create({
  bar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderColor: LINE,
    backgroundColor: '#ffffff',
  },
  cancelText: { color: MUTED, fontSize: 15 },
  title: { color: INK, fontSize: 16, fontWeight: '700' },
  saveText: { color: BLUE, fontSize: 15, fontWeight: '700' },
  saveTextDisabled: { color: '#bdbdbd', fontWeight: '600' },
});

const moduleStyles = StyleSheet.create({
  card: {
    backgroundColor: SECTION_BG,
    borderRadius: 14,
    padding: 14,
  },
  hint: { color: MUTED, fontSize: 12, marginBottom: 10, lineHeight: 17 },
  primaryButton: {
    backgroundColor: BLUE,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonPressed: { opacity: 0.88 },
  primaryButtonText: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  filePanel: { marginTop: 12 },
  filePanelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  filePanelTitle: { color: INK, fontSize: 13, fontWeight: '600' },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
  },
  fileName: { flex: 1, color: INK, fontSize: 13 },
  fileStatus: { fontSize: 12, fontWeight: '500' },
  removeText: { color: DANGER, fontSize: 12, fontWeight: '500' },
  quickBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 14 },
  quickText: { color: BLUE, fontSize: 14, fontWeight: '500' },
  quickDivider: { color: LINE, fontSize: 14 },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 10 },
  emptyTitle: { color: INK, fontSize: 15, fontWeight: '600' },
  emptySub: { color: MUTED, fontSize: 12, textAlign: 'center', paddingHorizontal: 24 },
  footerHint: { color: MUTED, fontSize: 12, textAlign: 'center', paddingTop: 4 },
});

const cardStyles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    shadowColor: CARD_SHADOW,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 1,
    shadowRadius: 4,
    elevation: 1,
  },
  cardSelected: { backgroundColor: BLUE_TINT },
  cardInvalid: { borderWidth: 1, borderColor: WARN_BORDER, backgroundColor: WARN_TINT },
  checkbox: {
    width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: '#c4c4c4', alignItems: 'center', justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: BLUE, borderColor: BLUE },
  checkboxDisabled: { borderColor: '#e0c4a8', backgroundColor: '#fbeee0' },
  title: { color: INK, fontSize: 15, fontWeight: '700', marginBottom: 6 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  infoText: { color: MUTED, fontSize: 12.5 },
  errorText: { color: DANGER, fontSize: 12, marginTop: 6 },
  sourceText: { color: '#a8a8a8', fontSize: 11, marginTop: 8, textAlign: 'right' },
});

const editPanelStyles = StyleSheet.create({
  panel: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
    backgroundColor: '#f4f6fa',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  field: { gap: 5, marginBottom: 8 },
  label: { fontSize: 12, color: MUTED, fontWeight: '500', paddingHorizontal: 2 },
  input: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: '#ffffff',
    color: INK,
    fontSize: 14,
    borderWidth: 1,
    borderColor: LINE,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  suffix: { color: MUTED, fontSize: 13 },
  saveButton: {
    backgroundColor: BLUE,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 4,
  },
  saveButtonText: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
});
