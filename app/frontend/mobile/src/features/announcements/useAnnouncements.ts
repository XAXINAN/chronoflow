import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getAnnouncements } from './announcementService';
import type { AnnouncementKind, AppAnnouncement } from './announcementService';
import { reopenAnnouncementsByKind } from './announcementSelection';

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

  const visible = items.filter(item => !dismissed.has(item.id));
  function dismiss(id: number) {
    const target = items.find(item => item.id === id);
    if (!target?.dismissible) return;
    setDismissed(previous => {
      if (previous.has(id)) return previous;
      const next = new Set(previous);
      next.add(id);
      return next;
    });
  }
  function reopenKind(kind: AnnouncementKind) {
    setDismissed(previous => reopenAnnouncementsByKind(previous, items, kind));
  }
  function hasKind(kind: AnnouncementKind) {
    return items.some(item => item.kind === kind);
  }
  return { items: visible, dismiss, reopenKind, hasKind };
}
