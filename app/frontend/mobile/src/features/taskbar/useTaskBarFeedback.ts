import { useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import appConfig from '../../../app.json';
import { useAppDialog } from '../../shared/components/AppDialog';
import { TASK_BAR_FEEDBACK_KEY } from '../../shared/services/storageKeys';
import { taskBarDiagnostics } from './native';

export const FEEDBACK_CATEGORIES = ['日程', '待办', '账号', '悬浮窗与通知', '其他'] as const;
export type FeedbackCategory = typeof FEEDBACK_CATEGORIES[number];
export const FEEDBACK_MAX_LENGTH = 500;

type Context = {
  enabled: boolean;
  desktopEnabled: boolean;
  statusEnabled: boolean;
  running: boolean;
  overlayPermission: boolean;
  usageAccess: boolean;
  notificationsAllowed: boolean;
  itemCount: number;
};

function formatDiagnosticsText(diag: Record<string, unknown>): string {
  const manufacturer = typeof diag.manufacturer === 'string' ? diag.manufacturer : '';
  const model = typeof diag.model === 'string' ? diag.model : '';
  const sdk = typeof diag.sdk === 'number' ? diag.sdk : Platform.Version;
  const device = [manufacturer, model].filter(Boolean).join(' ');
  return `${device || '未知设备'} / Android SDK ${sdk}`;
}

/** 任务条帮助页的反馈表单状态与本机持久化。 */
export function useTaskBarFeedback(context: Context) {
  const Alert = useAppDialog();
  const [formOpen, setFormOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>(FEEDBACK_CATEGORIES[0]);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const canSubmit = useMemo(() => message.trim().length > 0 && !submitting, [message, submitting]);

  const submitFeedback = async () => {
    const trimmed = message.trim();
    if (!trimmed) {
      Alert.alert('请填写反馈内容', '请描述你遇到的问题。');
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
          taskbarEnabled: context.enabled,
          desktopEnabled: context.desktopEnabled,
          statusEnabled: context.statusEnabled,
          taskbarRunning: context.running,
          overlayPermission: context.overlayPermission,
          notificationPermission: context.notificationsAllowed,
          usageAccess: context.usageAccess,
          batteryOptimizationIgnored: diag.batteryOptimizationIgnored === true,
          itemCount: context.itemCount,
        },
      };
      const raw = await AsyncStorage.getItem(TASK_BAR_FEEDBACK_KEY);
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
      await AsyncStorage.setItem(TASK_BAR_FEEDBACK_KEY, JSON.stringify(list));
      setMessage('');
      setSaved(true);
      Alert.alert('已记录在本机', '感谢你的反馈。反馈已保存在本机，不会自动提交到后台。');
    } catch {
      Alert.alert('记录失败', '暂时无法保存到本机，请稍后再试。');
    } finally {
      setSubmitting(false);
    }
  };

  return { formOpen, setFormOpen, category, setCategory, message, setMessage, submitting, saved, setSaved, canSubmit, submitFeedback };
}
