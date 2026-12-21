import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import type { EventItem, TodoItem } from '../../shared/models/api';
import { success, urgencyColors } from '../../shared/styles/theme';
import { getScheduleUrgencyStats, nextUrgencyRefreshAt } from './statistics';

const MAX_REFRESH_MS = 15 * 60_000;
const BOUNDARY_PADDING_MS = 1_000;
const MIN_REFRESH_MS = 1_000;

/** 统计页的时间刷新、分档计算与图例数据，组件只负责渲染。 */
export function useStatisticsController(events: EventItem[], todos: TodoItem[]) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (!active) return;
      const current = Date.now();
      setNow(current);
      const boundary = nextUrgencyRefreshAt(events, current);
      const delay = boundary == null
        ? MAX_REFRESH_MS
        : Math.min(MAX_REFRESH_MS, Math.max(MIN_REFRESH_MS, boundary - current + BOUNDARY_PADDING_MS));
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(arm, delay);
    };
    arm();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') arm();
    });
    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
      subscription.remove();
    };
  }, [events]);

  const scheduleStats = useMemo(() => getScheduleUrgencyStats(events, now), [events, now]);
  const todoStats = useMemo(() => ({
    total: todos.length,
    incomplete: todos.filter(todo => !todo.completed).length,
    complete: todos.filter(todo => todo.completed).length,
  }), [todos]);
  const todoGroups = useMemo(() => [
    { id: 'incomplete', label: '未完成', count: todoStats.incomplete, color: urgencyColors.soon },
    { id: 'complete', label: '已完成', count: todoStats.complete, color: success },
  ], [todoStats]);

  return { scheduleStats, todoStats, todoGroups };
}
