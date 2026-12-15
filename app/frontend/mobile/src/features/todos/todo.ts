import type { TodoItem } from '../../shared/models/api';

// 待办列表中的时间与地点副信息：各占一行，不用分隔符拼接。
export const todoMetaLines = (todo: TodoItem) => {
  const lines: string[] = [];
  if (todo.due_at) {
    const d = new Date(todo.due_at);
    if (!Number.isNaN(d.getTime())) lines.push(formatTodoDue(d));
  }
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
