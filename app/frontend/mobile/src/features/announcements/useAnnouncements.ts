import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getAnnouncements } from './announcementService';
import type { AnnouncementKind, AppAnnouncement } from './announcementService';
import { reopenAnnouncementsByKind } from './announcementSelection';

export function useAnnouncements(enabled: boolean, versionCode: number) {
  const [items, setItems] = useState<AppAnnouncement[]>([]);
  const [dismissed, setDismissed] = useState<Set<number>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const loadedRef = useRef(false);
  const loadingRef = useRef(false);

  async function refresh() {
    if (!enabled || loadingRef.current) return null;
    loadingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const data = await getAnnouncements(versionCode);
      if (Array.isArray(data)) {
        setItems(data);
        loadedRef.current = true;
        setLoaded(true);
        return data;
      } else {
        setError('公告加载失败，请稍后重试');
      }
    } catch {
      setError('公告加载失败，请稍后重试');
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
    return null;
  }

  useEffect(() => {
    if (!enabled || loadedRef.current) return;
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
  function reopenKind(kind: AnnouncementKind, sourceItems: AppAnnouncement[] = items) {
    setDismissed(previous => reopenAnnouncementsByKind(previous, sourceItems, kind));
  }
  function hasKind(kind: AnnouncementKind) {
    return items.some(item => item.kind === kind);
  }
  return { items: visible, dismiss, reopenKind, hasKind, loading, loaded, error, refresh };
}
