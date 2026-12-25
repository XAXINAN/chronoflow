import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getAnnouncements } from './announcementService';
import type { AppAnnouncement } from './announcementService';

export function useAnnouncements(enabled: boolean, versionCode: number) {
  const [items, setItems] = useState<AppAnnouncement[]>([]);
  const [dismissed, setDismissed] = useState<Set<number>>(() => new Set());
  const loaded = useRef(false);
  const loading = useRef(false);

  async function refresh() {
    if (!enabled || loading.current) return;
    loading.current = true;
    try {
      const data = await getAnnouncements(versionCode);
      if (Array.isArray(data)) {
        setItems(data);
        loaded.current = true;
      }
    } catch { /* 公告失败不影响正常启动与登录 */ }
    finally { loading.current = false; }
  }

  useEffect(() => {
    if (!enabled || loaded.current) return;
    void refresh();
  }, [enabled, versionCode]);

  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [enabled, versionCode]);

  const current = items.find(item => !dismissed.has(item.id)) ?? null;
  function dismiss() {
    if (!current?.dismissible) return;
    setDismissed(previous => new Set(previous).add(current.id));
  }
  return { current, dismiss };
}
