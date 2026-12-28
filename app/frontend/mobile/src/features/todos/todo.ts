import type { TodoItem } from '../../shared/models/api';

export const todoDueLabel = (todo: Pick<TodoItem, 'due_at'>, now = new Date()) => {
  if (!todo.due_at) return null;
  const date = new Date(todo.due_at);
  return Number.isNaN(date.getTime()) ? null : formatTodoDue(date, now);
};

const dueTimestamp = (value: TodoItem['due_at']) => {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
};

/**
 * 待办列表排序：有截止时间的在前并按时间升序；无截止时间的后置。
 * 同一时间或无时间时，群组待办排在个人待办之前。
 */
export function sortTodosForList<T extends Pick<TodoItem, 'due_at' | 'source'>>(todos: readonly T[]): T[] {
  return [...todos].sort((left, right) => {
    const leftDue = dueTimestamp(left.due_at);
    const rightDue = dueTimestamp(right.due_at);
    if (leftDue !== rightDue) {
      if (leftDue === null) return 1;
      if (rightDue === null) return -1;
      return leftDue - rightDue;
    }
    const leftPersonal = left.source !== 'group';
    const rightPersonal = right.source !== 'group';
    if (leftPersonal !== rightPersonal) return leftPersonal ? 1 : -1;
    return 0;
  });
}

// 待办列表中的时间与地点副信息：各占一行，不用分隔符拼接。
export const todoMetaLines = (todo: TodoItem) => {
  const lines: string[] = [];
  const due = todoDueLabel(todo);
  if (due) lines.push(due);
  if (todo.place_name) lines.push(todo.place_name);
  return lines;
};
// 待办时间显示：今天/明天用相对日，其余一律显示完整年月日，
// 避免跨年时只看到「2/6」无法判断是哪一年。
export const formatTodoDue = (date: Date, now = new Date()) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1);
  if (sameDay(date, now)) return `今天 ${time}`;
  if (sameDay(date, tomorrow)) return `明天 ${time}`;
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${time}`;
};
