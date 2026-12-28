import { useEffect, useMemo, useState } from 'react';
import type { EventItem, TodoItem } from '../../shared/models/api';
import { eventAnchorTime, getOccurrences } from './schedule';

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** 日历主页的搜索与日期聚合；组件只消费结果。 */
export function useCalendarSearch(events: EventItem[], todos: TodoItem[], selected: Date) {
  const [searchQuery, setSearchQuery] = useState('');
  const currentItems = useMemo(() => getOccurrences(events, selected), [events, selected]);
  const searchText = useDebouncedValue(searchQuery, 200).trim().toLocaleLowerCase();
  const eventSearchIndex = useMemo(() => events.map(event => ({
    event,
    haystack: [event.title, event.notes, event.place_name, event.address, event.group_name]
      .filter((value): value is string => typeof value === 'string')
      .map(value => value.toLocaleLowerCase())
      .join('\u0000'),
  })), [events]);
  const todoSearchIndex = useMemo(() => todos.map(todo => ({
    todo,
    haystack: [todo.title, todo.group_name]
      .filter((value): value is string => typeof value === 'string')
      .map(value => value.toLocaleLowerCase())
      .join('\u0000'),
  })), [todos]);
  const eventSearchResults = useMemo(
    () => (searchText
      ? eventSearchIndex.filter(entry => entry.haystack.includes(searchText)).map(entry => entry.event)
        .sort((a, b) => eventAnchorTime(b) - eventAnchorTime(a))
      : []),
    [eventSearchIndex, searchText],
  );
  const todoSearchResults = useMemo(
    () => (searchText ? todoSearchIndex.filter(entry => entry.haystack.includes(searchText)).map(entry => entry.todo) : []),
    [todoSearchIndex, searchText],
  );
  return {
    searchQuery,
    setSearchQuery,
    searchText,
    currentItems,
    eventSearchResults,
    todoSearchResults,
    visibleEvents: searchText ? eventSearchResults : currentItems,
  };
}
