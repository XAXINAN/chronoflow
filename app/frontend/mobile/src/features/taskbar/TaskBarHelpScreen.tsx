import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import appConfig from '../../../app.json';
import { accent, ink, line, muted, success } from '../../shared/styles/theme';
import {
  identifyTaskBarDevice,
  orderedTaskBarDeviceGuides,
  taskBarDeviceStepsText,
} from './deviceGuide';
import { taskBarDiagnostics } from './native';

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

const FEEDBACK_KEY = 'chronoflow-taskbar-feedback-v1';
const FEEDBACK_MAX_LENGTH = 500;

const FEEDBACK_CATEGORIES = ['机型设置缺失', '任务条不显示', '重复或残留', '刷新不同步', '其他'] as const;
type FeedbackCategory = typeof FEEDBACK_CATEGORIES[number];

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
    answer: '不同品牌和系统版本的菜单名称、层级可能略有差异；可在“我的 → 任务条 → 本机后台保活”点按钮尝试直达，或在系统设置搜索「自启动」「后台运行」「电池优化」「悬浮窗」。',
  },
];

const FAQ_SECTIONS: FaqSection[] = [
  {
    title: '显示入口',
    items: [
      {
        id: 'split-entry',
        question: '桌面任务条和状态栏/锁屏可以分开开启吗？',
        answer: '可以。在“我的 → 任务条 → 显示入口”里有两个独立开关：只开「状态栏与锁屏」时不需要悬浮窗权限，也不会出现桌面悬浮条；只开「桌面悬浮条」时也不会显示状态栏任务卡。关闭全部入口才会停止服务并清理本地快照。',
      },
      {
        id: 'desktop-only-notification',
        question: '为什么只开桌面悬浮条时通知栏还有一条常驻通知？',
        answer: 'Android 要求后台悬浮窗运行在前台服务中，前台服务必须保留一条系统通知。只开桌面悬浮条时，这里会使用低优先级、静音且锁屏隐藏的“桌面任务条运行中”通知，不显示任务卡内容；关闭桌面悬浮条后就会消失。',
      },
    ],
  },
  {
    title: '刷新与更新',
    items: [
      {
        id: 'refresh-when',
        question: '任务条什么时候刷新？',
        answer: '打开时纪流、从后台回到前台或日程、待办数据变化时，任务条会同步刷新；后台运行时也会在时间边界自动重算五色分组（例如从「紧急」跨到「较急」）、在日程到点时自动移除日程，逾期未完成的待办仍会保留并标注「已逾期」。',
      },
      {
        id: 'refresh-other-device',
        question: '其他设备新发的组织任务多久会出现？',
        answer: '其他设备新发的组织任务，需要在本机打开时纪流或收到推送完成同步后才会更新；悬浮条本身不直接联网拉取数据。',
      },
      {
        id: 'pending-sync',
        question: '在任务条勾选待办后，什么时候同步？可以撤销吗？',
        answer: '勾选后会先记为本机“待同步”，回到时纪流时自动提交到服务器；尚未同步前，可以在任务条展开卡片或通知栏里点“撤销”恢复。同步失败时记录会保留在本机，并可在“我的 → 任务条 → 待同步勾选”里重试。',
      },
    ],
  },
  {
    title: '划掉后台后消失',
    items: [
      {
        id: 'kill-reason',
        question: '为什么划掉后台后任务条消失了？',
        answer: '先区分三种情况：①打开时纪流、锁屏或息屏时任务条会主动隐藏，回到桌面会恢复，这是正常设计；②在其他 App 里消失，可能是该 App（如银行、视频、游戏）启用了隐藏悬浮窗，这是系统安全限制，无法绕过，可以改用状态栏/锁屏入口；③回到桌面后仍长时间不出现，通常是系统省电策略清理了后台服务，请按下方机型设置允许自启动、后台活动并把电池策略设为不限制。',
      },
      {
        id: 'keep-alive',
        question: '怎样降低被系统清理的概率？',
        answer: '在“我的 → 任务条 → 权限设置”里把“电池优化”设为不限制；再到“本机后台保活”点“打开本机自启动 / 后台设置”，按机型允许自启动、关联启动和后台活动。部分系统还支持在最近任务里锁定时纪流。普通第三方 App 无法绕过系统清理，但这样能明显降低被清理的概率。',
      },
      {
        id: 'swipe-close-confirm',
        question: '左滑或上滑关闭任务条会误触吗？',
        answer: '不会。第一次左滑或上滑只显示“再滑一次关闭”的确认提示，短时间内再次操作才会关闭桌面悬浮条。若“状态栏与锁屏”仍开启，它会继续保留；也可以在“我的 → 任务条”里分别关闭两个入口。',
      },
    ],
  },
  {
    title: '悬浮窗与权限',
    items: [
      {
        id: 'overlay-required',
        question: '为什么必须开启悬浮窗权限？',
        answer: '只有「桌面悬浮条」需要悬浮窗权限，因为它要显示在桌面和其他 App 上方。只开启「状态栏与锁屏」时不需要悬浮窗权限。',
      },
      {
        id: 'notification-permission',
        question: '通知权限有什么用？',
        answer: '通知权限主要影响通知栏卡片、锁屏任务卡和常驻服务通知的显示；没有通知权限时，桌面悬浮条仍可显示，但通知栏和锁屏卡片可能看不到。',
      },
      {
        id: 'usage-access',
        question: '使用情况访问是做什么的？会读取内容吗？',
        answer: '使用情况访问是可选的，仅用于判断当前在桌面还是其他 App，从而决定显示完整胶囊还是缩短细条；它只识别前台应用包名，不读取任何应用内容。不授权也能用，只是不会自动收成细条。',
      },
      {
        id: 'overlay-hidden-by-app',
        question: '为什么进入某些 App 后悬浮条会消失？',
        answer: '银行、支付、视频、游戏和部分安全页面会主动隐藏其他应用的悬浮窗，这是 Android 的系统安全限制。此时悬浮窗权限仍然有效，退出该 App 后会自动恢复；如果不想受它影响，可以同时开启「状态栏与锁屏」入口。',
      },
    ],
  },
  {
    title: '通知栏与锁屏',
    items: [
      {
        id: 'three-forms',
        question: '通知栏、锁屏和悬浮条有什么区别？',
        answer: '通知栏卡片、锁屏卡片和悬浮条是三套展示形态：悬浮条显示在桌面和其他 App 上方；通知栏卡片可点选分组、收起列表；锁屏卡片随系统通知设置显示。前两者属于「状态栏与锁屏」入口，可以独立于桌面悬浮条开启。',
      },
      {
        id: 'delete-notification',
        question: '划掉通知卡片会同时关闭桌面任务条吗？',
        answer: '不会。删除通知卡片只关闭「状态栏与锁屏」入口；如果桌面悬浮条仍开启，它会继续显示。反过来，左滑关闭桌面悬浮条也不会关闭状态栏与锁屏入口。',
      },
      {
        id: 'lockscreen-missing',
        question: '锁屏上为什么不显示任务条？',
        answer: '请依次检查：通知权限是否开启、任务条通知渠道是否被关闭或静音、系统锁屏通知开关是否打开，以及是否开启了勿扰模式。',
      },
      {
        id: 'lockscreen-hide-title',
        question: '锁屏上会显示任务标题吗？可以隐藏吗？',
        answer: '默认会显示完整任务标题；可以在“我的 → 任务条 → 锁屏隐藏任务标题”打开开关，开启后锁屏只显示任务数量，解锁后的通知栏仍显示完整标题。',
      },
      {
        id: 'own-app-hidden',
        question: '打开时纪流后悬浮条为什么不见了？',
        answer: '进入时纪流后悬浮条会暂时隐藏，避免遮挡页面内容；回到桌面或其他 App 后会再恢复显示。',
      },
    ],
  },
  {
    title: '横屏与显示',
    items: [
      {
        id: 'landscape',
        question: '横屏时任务条位置怎么变？',
        answer: '横屏时任务条会自动上移到状态栏下方或顶部安全区；状态栏隐藏或全屏时贴顶显示（距屏幕顶部约 2dp），避免遮挡内容。展开的任务总览卡片也会紧跟任务条下方。',
      },
      {
        id: 'card-more',
        question: '展开任务总览后能看更多事项吗？',
        answer: '可以。桌面任务总览默认显示前 3 项，点底部“查看更多”可展开到 5 项；更多事项可继续点“打开时纪流”查看。通知栏卡片显示当前分组前 2 项。',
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
        answer: '色段宽度按各组事项数量比例分配，不是按紧急程度；空组不占彩色段。数量悬殊时会保留最小可见宽度，避免某一组细到看不清或点不到。',
      },
      {
        id: 'tap-filter',
        question: '点颜色筛选后怎么取消？',
        answer: '点任一颜色会切换到该分组；再点当前选中的同色，即可收起回到全部事项。',
      },
    ],
  },
  {
    title: '显示范围',
    items: [
      {
        id: 'scope',
        question: '哪些事项不会出现在任务条？',
        answer: '已经完成的待办不显示；已过开始时间的日程自动移出；没有截止时间或日期的待办不进入任务条。任务条只呈现能排出先后顺序的日程和待办。',
      },
      {
        id: 'source',
        question: '组织事项和个人事项怎么区分？',
        answer: '事项会带来源标记：日程和待办会标注类型，组织事项还会显示所属组织名，方便和个人事项区分。',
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
        answer: '任务条摘要只保存在本机（应用私有存储），用于桌面和通知栏展示，以及离线勾选后的本地待同步队列。',
      },
      {
        id: 'usage-privacy',
        question: '使用情况访问会读取内容吗？',
        answer: '不会。它只用于识别前台应用包名来判断桌面还是其他 App，不读取任何应用内容。',
      },
      {
        id: 'lockscreen-title',
        question: '锁屏上会显示任务条标题吗？',
        answer: '默认显示；可在“我的 → 任务条”打开“锁屏隐藏任务标题”，开启后锁屏只显示任务数量，解锁后的通知栏仍显示完整标题。系统本身的通知与锁屏设置也会影响最终展示。',
      },
      {
        id: 'disable-cleanup',
        question: '关闭任务条后会清理本地数据吗？',
        answer: '只有两个显示入口都关闭时才会停止前台服务并清理本地保存的任务摘要快照；仅关闭其中一个入口不会清理数据，另一个入口仍可继续显示。重新开启后会重新同步数据。',
      },
    ],
  },
];

function formatDiagnosticsText(diag: Record<string, unknown>): string {
  const manufacturer = typeof diag.manufacturer === 'string' ? diag.manufacturer : '';
  const model = typeof diag.model === 'string' ? diag.model : '';
  const sdk = typeof diag.sdk === 'number' ? diag.sdk : Platform.Version;
  const device = [manufacturer, model].filter(Boolean).join(' ');
  return `${device || '未知设备'} / Android SDK ${sdk}`;
}

export function TaskBarHelpScreen(props: Props) {
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({ [`device-${CURRENT_DEVICE_GUIDE.key}`]: true });
  const [formOpen, setFormOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>(FEEDBACK_CATEGORIES[0]);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

  const toggle = (id: string) => setOpenKeys(prev => ({ ...prev, [id]: !prev[id] }));
  const canSubmit = useMemo(() => message.trim().length > 0 && !submitting, [message, submitting]);

  const submitFeedback = async () => {
    const trimmed = message.trim();
    if (!trimmed) {
      Alert.alert('请填写反馈内容', '请描述你遇到的问题或缺失的机型设置。');
      return;
    }
    setSubmitting(true);
    setSaved(false);
    try {
      const diag = await taskBarDiagnostics().catch(() => ({} as Record<string, unknown>));
      const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: new Date().toISOString(),
        category,
        message: trimmed,
        diagnostics: {
          appVersion: appConfig.expo.version,
          versionCode: appConfig.expo.android.versionCode,
          platform: Platform.OS,
          device: formatDiagnosticsText(diag),
          taskbarEnabled: props.enabled,
          desktopEnabled: props.desktopEnabled,
          statusEnabled: props.statusEnabled,
          taskbarRunning: props.running,
          overlayPermission: props.overlayPermission,
          notificationPermission: props.notificationsAllowed,
          usageAccess: props.usageAccess,
          batteryOptimizationIgnored: diag.batteryOptimizationIgnored === true,
          itemCount: props.itemCount,
        },
      };
      const raw = await AsyncStorage.getItem(FEEDBACK_KEY);
      let list: unknown[] = [];
      if (raw) {
        try {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) list = parsed;
        } catch {
          list = [];
        }
      }
      list.push(entry);
      await AsyncStorage.setItem(FEEDBACK_KEY, JSON.stringify(list));
      setMessage('');
      setSaved(true);
      Alert.alert('已记录在本机', '感谢你的反馈。反馈已保存在本机，不会自动提交到后台。');
    } catch {
      Alert.alert('记录失败', '暂时无法保存到本机，请稍后再试。');
    } finally {
      setSubmitting(false);
    }
  };

  return <View style={styles.page}>
    {FAQ_SECTIONS.map(section => <View key={section.title}>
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
        accessibilityLabel={formOpen ? '收起反馈表单' : '没有找到答案？补充机型或反馈问题'}
      >
        <Text style={styles.feedbackToggleText}>没有找到答案？补充机型或反馈问题</Text>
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
          placeholder="请描述你的机型、系统版本和具体现象"
          placeholderTextColor="#a0a5a0"
          multiline
          maxLength={FEEDBACK_MAX_LENGTH}
          editable={!submitting}
          style={styles.input}
          accessibilityLabel="反馈内容"
        />
        <Text style={styles.counter}>{message.length}/{FEEDBACK_MAX_LENGTH}</Text>
        <Text style={styles.hint}>提交时会自动附带 App 版本、平台、设备型号、系统版本、任务条状态、权限和可显示事项数量等诊断信息，只保存在本机。</Text>
        {saved && <Text style={styles.savedText}>已记录在本机，感谢你的反馈。</Text>}
        <Pressable
          onPress={() => void submitFeedback()}
          disabled={!canSubmit}
          style={[styles.submitButton, !canSubmit && styles.submitButtonDisabled]}
          accessibilityRole="button"
          accessibilityLabel="提交反馈"
        >
          <Text style={styles.submitText}>{submitting ? '记录中…' : '提交反馈'}</Text>
        </Pressable>
      </View>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  page: { paddingBottom: 28 },
  sectionTitle: { color: ink, fontSize: 13, fontWeight: '700', marginTop: 22, marginBottom: 9 },
  card: { backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 16 },
  qaItem: { paddingVertical: 4 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line },
  questionRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 4 },
  questionText: { flex: 1, color: ink, fontSize: 13, fontWeight: '600', lineHeight: 19 },
  answerText: { color: '#5f665f', fontSize: 12, lineHeight: 20, paddingBottom: 9 },
  feedbackToggle: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  feedbackToggleText: { flex: 1, color: ink, fontSize: 13, fontWeight: '600' },
  form: { paddingBottom: 16 },
  fieldLabel: { color: ink, fontSize: 12, fontWeight: '600', marginTop: 12, marginBottom: 7 },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryChip: { borderRadius: 16, borderWidth: 1, borderColor: line, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 7 },
  categoryChipActive: { borderColor: accent, backgroundColor: accent },
  categoryText: { color: muted, fontSize: 12 },
  categoryTextActive: { color: '#fff', fontWeight: '700' },
  input: { minHeight: 96, borderRadius: 12, borderWidth: 1, borderColor: line, paddingHorizontal: 12, paddingVertical: 10, color: ink, fontSize: 13, textAlignVertical: 'top', backgroundColor: '#fafaf8' },
  counter: { alignSelf: 'flex-end', color: muted, fontSize: 10.5, marginTop: 4 },
  hint: { color: '#989d97', fontSize: 10.5, lineHeight: 17, marginTop: 6 },
  savedText: { color: success, fontSize: 12, fontWeight: '600', marginTop: 10 },
  submitButton: { marginTop: 12, height: 42, borderRadius: 21, backgroundColor: accent, alignItems: 'center', justifyContent: 'center' },
  submitButtonDisabled: { opacity: 0.4 },
  submitText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
