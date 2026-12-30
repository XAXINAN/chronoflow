import * as themeTokens from '../../shared/styles/theme';
import { surface } from '../../shared/styles/theme';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { accent, ink, line, muted, success } from '../../shared/styles/theme';
import { FEEDBACK_CATEGORIES, FEEDBACK_MAX_LENGTH, useTaskBarFeedback } from './useTaskBarFeedback';
import { identifyTaskBarDevice, orderedTaskBarDeviceGuides, taskBarDeviceStepsText } from './deviceGuide';

type Props = {
  enabled: boolean;
  desktopEnabled: boolean;
  statusEnabled: boolean;
  running: boolean;
  overlayPermission: boolean;
  usageAccess: boolean;
  notificationsAllowed: boolean;
  itemCount: number;
};

type FaqItem = { id: string; question: string; answer: string };
type FaqSection = { title: string; items: FaqItem[] };

import { TASK_BAR_FEEDBACK_KEY } from '../../shared/services/storageKeys';
const APP_FAQ_SECTIONS: FaqSection[] = [
  { title: '日程与待办', items: [
    { id: 'create-event', question: '如何新建日程或待办？', answer: '在日历或待办页点击「新建」，填写后保存。' },
    { id: 'quick-entry', question: '如何使用快速录入？', answer: '在新建页输入文字或添加文件后点击「识别」；多条结果会先进入确认页。' },
    { id: 'calendar-import', question: '如何添加到系统日历？', answer: '在「系统日历同步」选择内容，或在日程、待办详情中点「导入日历」。' },
    { id: 'repeat', question: '如何设置重复日程？', answer: '新建或编辑日程时开启重复，设置频率和结束条件。' },
  ] },
  { title: '账号', items: [
    { id: 'password', question: '如何修改密码？', answer: '我的 → 设置 → 修改密码。' },
    { id: 'profile', question: '如何修改个人资料？', answer: '我的 → 设置 → 个人资料。' },
  ] },
];

const ANDROID_DEVICE = Platform.OS === 'android'
  ? (Platform.constants as unknown as { Manufacturer?: string; Brand?: string; Model?: string })
  : {};
const CURRENT_DEVICE_GUIDE = identifyTaskBarDevice({
  manufacturer: ANDROID_DEVICE.Manufacturer,
  brand: ANDROID_DEVICE.Brand,
  model: ANDROID_DEVICE.Model,
});
const DEVICE_FAQ_ITEMS: FaqItem[] = [
  ...orderedTaskBarDeviceGuides(CURRENT_DEVICE_GUIDE).map(guide => ({
    id: `device-${guide.key}`,
    question: `${guide.key === CURRENT_DEVICE_GUIDE.key ? '本机 · ' : ''}${guide.brand}怎么设置？`,
    answer: taskBarDeviceStepsText(guide),
  })),
  {
    id: 'paths-note',
    question: '为什么我找不到上面写的菜单？',
    answer: '不同系统版本的菜单名称可能不同。可在系统设置搜索「自启动」「后台运行」「电池优化」「悬浮窗」，或从「权限设置 → 本机后台设置」直达。',
  },
];

const FAQ_SECTIONS: FaqSection[] = [
  {
    title: '显示入口',
    items: [
      {
        id: 'split-entry',
        question: '桌面任务条和状态栏/锁屏可以分开开启吗？',
        answer: '可以，两个入口独立。仅开「状态栏与锁屏」不需要悬浮窗权限；两个都关闭后才会停止服务并清理本地快照。',
      },
      {
        id: 'desktop-only-notification',
        question: '为什么只开桌面悬浮条时通知栏还有一条常驻通知？',
        answer: 'Android 要求悬浮窗在后台以常驻通知运行。仅开桌面悬浮条时，会显示静音、锁屏隐藏的「桌面任务条运行中」通知；关闭后消失。',
      },
    ],
  },
  {
    title: '刷新与更新',
    items: [
      {
        id: 'refresh-when',
        question: '任务条什么时候刷新？',
        answer: '打开或回到时纪流、数据变化、跨过时间边界时会自动刷新；日程到点自动移出，逾期待办保留并标注「已逾期」。',
      },
      {
        id: 'pending-sync',
        question: '在任务条勾选待办后，什么时候同步？可以撤销吗？',
        answer: '勾选后先保存在本机，回到时纪流时自动同步；同步前可在任务条或通知栏点「撤销」，失败后可在设置中重试。',
      },
    ],
  },
  {
    title: '划掉后台后消失',
    items: [
      {
        id: 'kill-reason',
        question: '为什么划掉后台后任务条消失了？',
        answer: '打开时纪流、锁屏或息屏时隐藏属正常；在其他 App 内消失可能是对方禁止悬浮窗，属系统限制；回到桌面仍不出现通常是后台被清理，可按机型设置保活。',
      },
      {
        id: 'keep-alive',
        question: '怎样降低被系统清理的概率？',
        answer: '后台保活默认开启。再把「电池优化」设为不限制，并在「本机后台设置」允许自启动、关联启动和后台活动。',
      },
      {
        id: 'swipe-close-confirm',
        question: '左滑或上滑关闭任务条会误触吗？',
        answer: '第一次操作会提示「再滑一次关闭」，短时间内再次操作才会关闭桌面悬浮条；状态栏与锁屏入口不受影响。',
      },
    ],
  },
  {
    title: '悬浮窗与权限',
    items: [
      {
        id: 'overlay-required',
        question: '为什么必须开启悬浮窗权限？',
        answer: '只有桌面悬浮条需要悬浮窗权限；状态栏与锁屏不需要。',
      },
      {
        id: 'notification-permission',
        question: '通知权限有什么用？',
        answer: '用于通知栏卡片、锁屏任务卡和常驻通知；未授权时桌面悬浮条仍可使用。',
      },
      {
        id: 'usage-access',
        question: '使用情况访问是做什么的？会读取内容吗？',
        answer: '可选，仅用于判断当前是否在桌面，以决定显示完整胶囊或细条；不会读取应用内容。',
      },
      {
        id: 'overlay-hidden-by-app',
        question: '为什么进入某些 App 后悬浮条会消失？',
        answer: '银行、支付、视频、游戏等页面可能主动隐藏悬浮窗，这是 Android 的安全限制，退出后会自动恢复。也可同时开启状态栏与锁屏入口。',
      },
    ],
  },
  {
    title: '通知栏与锁屏',
    items: [
      {
        id: 'three-forms',
        question: '通知栏、锁屏和悬浮条有什么区别？',
        answer: '悬浮条显示在桌面和其他应用上方；通知栏卡片可筛选分组；锁屏卡片随系统通知设置显示。通知栏与锁屏属于「状态栏与锁屏」入口。',
      },
      {
        id: 'delete-notification',
        question: '划掉通知卡片会同时关闭桌面任务条吗？',
        answer: '不会。两个入口独立，删除通知卡片不影响桌面悬浮条，反之亦然。',
      },
      {
        id: 'lockscreen-missing',
        question: '锁屏上为什么不显示任务条？',
        answer: '依次检查通知权限、任务条通知渠道、系统锁屏通知和勿扰模式。',
      },
      {
        id: 'lockscreen-hide-title',
        question: '锁屏上会显示任务标题吗？可以隐藏吗？',
        answer: '默认显示完整标题；可在「悬浮窗与通知」开启「锁屏隐藏任务标题」，锁屏只显示数量，通知栏不受影响。',
      },
      {
        id: 'own-app-hidden',
        question: '打开时纪流后悬浮条为什么不见了？',
        answer: '进入时纪流后会自动隐藏，回到桌面或其他应用后恢复。',
      },
    ],
  },
  {
    title: '横屏与显示',
    items: [
      {
        id: 'landscape',
        question: '横屏时任务条位置怎么变？',
        answer: '横屏时自动上移到顶部安全区；状态栏隐藏或全屏时贴顶显示，任务总览紧跟下方。',
      },
      {
        id: 'card-more',
        question: '展开任务总览后能看更多事项吗？',
        answer: '桌面任务总览默认显示 3 项，点「查看更多」展开到 5 项；通知栏显示当前分组前 2 项。',
      },
    ],
  },
  {
    title: '五色与比例',
    items: [
      {
        id: 'five-colors',
        question: '五种颜色分别代表什么时间范围？',
        answer: '24 小时内为「紧急」，1–3 天为「较急」，3–7 天为「近期」，7–30 天为「计划中」，30 天以上为「远期」。日程到开始时间后自动移出任务条；逾期未完成的待办仍留在「紧急」，并标注「已逾期」。',
      },
      {
        id: 'segment-width',
        question: '色段长度按什么分配？',
        answer: '按各组事项数量比例分配，空组不占色段；数量悬殊时会保留最小可见宽度。',
      },
      {
        id: 'tap-filter',
        question: '点颜色筛选后怎么取消？',
        answer: '点颜色筛选，再点同一颜色收起。',
      },
    ],
  },
  {
    title: '显示范围',
    items: [
      {
        id: 'scope',
        question: '哪些事项不会出现在任务条？',
        answer: '已完成待办、已开始的日程、没有时间的待办不会显示；自己发布的群日程和群待办、以及群内指定的接收事项会正常显示。',
      },
    ],
  },
  {
    title: '各机型设置',
    items: DEVICE_FAQ_ITEMS,
  },
  {
    title: '隐私与数据',
    items: [
      {
        id: 'local-data',
        question: '任务条的数据保存在哪里？',
        answer: '任务条摘要仅保存在本机，供桌面、通知栏展示和离线勾选同步。',
      },
      {
        id: 'disable-cleanup',
        question: '关闭任务条后会清理本地数据吗？',
        answer: '两个入口都关闭后才会停止服务并清理本地快照；只关闭一个不会清理。重新开启后会重新同步。',
      },
    ],
  },
];

export function TaskBarHelpScreen(props: Props) {
  const { formOpen, setFormOpen, category, setCategory, message, setMessage, submitting, saved, setSaved, canSubmit, submitFeedback } = useTaskBarFeedback(props);
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({ [`device-${CURRENT_DEVICE_GUIDE.key}`]: true });
  const toggle = (id: string) => setOpenKeys(prev => ({ ...prev, [id]: !prev[id] }));

  return <View style={styles.page}>
    {[...APP_FAQ_SECTIONS, ...FAQ_SECTIONS].map(section => <View key={section.title}>
      <Text style={styles.sectionTitle}>{section.title}</Text>
      <View style={styles.card}>
        {section.items.map((item, index) => {
          const open = !!openKeys[item.id];
          const last = index === section.items.length - 1;
          return <View key={item.id} style={[styles.qaItem, !last && styles.rowDivider]}>
            <Pressable
              style={styles.questionRow}
              onPress={() => toggle(item.id)}
              accessibilityRole="button"
              accessibilityLabel={open ? `收起问题：${item.question}` : `展开问题：${item.question}`}
            >
              <Text style={styles.questionText}>{item.question}</Text>
              <MaterialDesignIcons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={muted} />
            </Pressable>
            {open && <Text style={styles.answerText}>{item.answer}</Text>}
          </View>;
        })}
      </View>
    </View>)}

    <Text style={styles.sectionTitle}>补充与反馈</Text>
    <View style={styles.card}>
      <Pressable
        style={styles.feedbackToggle}
        onPress={() => { setFormOpen(value => !value); setSaved(false); }}
        accessibilityRole="button"
        accessibilityLabel={formOpen ? '收起反馈表单' : '反馈问题'}
      >
        <Text style={styles.feedbackToggleText}>反馈问题</Text>
        <MaterialDesignIcons name={formOpen ? 'chevron-up' : 'chevron-down'} size={20} color={muted} />
      </Pressable>
      {formOpen && <View style={styles.form}>
        <Text style={styles.fieldLabel}>问题分类</Text>
        <View style={styles.categoryRow}>
          {FEEDBACK_CATEGORIES.map(item => <Pressable
            key={item}
            onPress={() => { setCategory(item); setSaved(false); }}
            style={[styles.categoryChip, category === item && styles.categoryChipActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: category === item }}
            accessibilityLabel={`问题分类 ${item}`}
          >
            <Text style={[styles.categoryText, category === item && styles.categoryTextActive]}>{item}</Text>
          </Pressable>)}
        </View>
        <Text style={styles.fieldLabel}>问题描述</Text>
        <TextInput
          value={message}
          onChangeText={value => { setMessage(value); setSaved(false); }}
          placeholder="请描述遇到的问题"
          placeholderTextColor={themeTokens.textPlaceholder}
          multiline
          maxLength={FEEDBACK_MAX_LENGTH}
          editable={!submitting}
          style={styles.input}
          accessibilityLabel="反馈内容"
        />
        <Text style={styles.counter}>{message.length}/{FEEDBACK_MAX_LENGTH}</Text>
        <Text style={styles.hint}>反馈仅保存在本机，不会提交到后台。</Text>
        {saved && <Text style={styles.savedText}>已保存到本机。</Text>}
        <Pressable
          onPress={() => void submitFeedback()}
          disabled={!canSubmit}
          style={[styles.submitButton, !canSubmit && styles.submitButtonDisabled]}
          accessibilityRole="button"
          accessibilityLabel="保存反馈"
        >
          <Text style={styles.submitText}>{submitting ? '保存中…' : '保存反馈'}</Text>
        </Pressable>
      </View>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  page: { paddingBottom: 28 },
  sectionTitle: { color: ink, fontSize: 13, fontWeight: '700', marginTop: 22, marginBottom: 9 },
  card: { backgroundColor: surface, borderRadius: 20, borderWidth: 1, borderColor: line, paddingHorizontal: 15 },
  qaItem: { paddingVertical: 4 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line },
  questionRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 4 },
  questionText: { flex: 1, color: ink, fontSize: 13, fontWeight: '600', lineHeight: 19 },
  answerText: { color: themeTokens.textOliveDeep, fontSize: 12, lineHeight: 20, paddingBottom: 9 },
  feedbackToggle: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  feedbackToggleText: { flex: 1, color: ink, fontSize: 13, fontWeight: '600' },
  form: { paddingBottom: 16 },
  fieldLabel: { color: ink, fontSize: 12, fontWeight: '600', marginTop: 12, marginBottom: 7 },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryChip: { borderRadius: 16, borderWidth: 1, borderColor: line, backgroundColor: surface, paddingHorizontal: 12, paddingVertical: 7 },
  categoryChipActive: { borderColor: accent, backgroundColor: accent },
  categoryText: { color: muted, fontSize: 12 },
  categoryTextActive: { color: surface, fontWeight: '700' },
  input: { minHeight: 96, borderRadius: 12, borderWidth: 1, borderColor: line, paddingHorizontal: 12, paddingVertical: 10, color: ink, fontSize: 13, textAlignVertical: 'top', backgroundColor: themeTokens.surfacePaperAlt },
  counter: { alignSelf: 'flex-end', color: muted, fontSize: 10.5, marginTop: 4 },
  hint: { color: themeTokens.textTertiaryMuted, fontSize: 10.5, lineHeight: 17, marginTop: 6 },
  savedText: { color: success, fontSize: 12, fontWeight: '600', marginTop: 10 },
  submitButton: { marginTop: 12, height: 42, borderRadius: 21, backgroundColor: accent, alignItems: 'center', justifyContent: 'center' },
  submitButtonDisabled: { opacity: 0.4 },
  submitText: { color: surface, fontSize: 13, fontWeight: '700' },
});
