import type { EventItem, GroupEventItem, GroupTodoItem, TodoItem } from '../../shared/models/api';
import { groupEventAsCalendarItem, groupTodoAsTodoItem } from './groupService';

export {
  ALL_CONTENT_SOURCE_FILTER,
  filterMixedContent,
  matchesContentFilter,
  pruneContentSourceFilter,
} from './sourceSelection';
export type { ContentSourceFilter } from './sourceSelection';

export function groupEventDisplayKey(item: Pick<EventItem, 'id' | 'source' | 'group_event_id' | 'occurrence_date'>) {
  return item.source === 'group'
    ? `group-event:${item.group_event_id ?? item.id}:${item.occurrence_date ?? ''}`
    : `personal-event:${item.id}`;
}

export function groupTodoDisplayKey(item: Pick<TodoItem, 'id' | 'source' | 'group_todo_id'>) {
  return item.source === 'group'
    ? `group-todo:${item.group_todo_id ?? item.id}`
    : `personal-todo:${item.id}`;
}

export function mergeCalendarItems(events: readonly EventItem[], groupEvents: readonly GroupEventItem[]) {
  return [...events, ...groupEvents.map(groupEventAsCalendarItem)];
}

export function mergeTodoItems(todos: readonly TodoItem[], groupTodos: readonly GroupTodoItem[]) {
  return [...todos, ...groupTodos.map(groupTodoAsTodoItem)];
}
