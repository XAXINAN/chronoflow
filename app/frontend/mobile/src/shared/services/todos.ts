import { api } from './api';
import type { TodoItem } from '../models/api';

export function setTodoCompleted(token: string, id: number, completed: boolean, timeoutMs?: number): Promise<TodoItem> {
  return api<TodoItem>(`/todos/${id}`, token, {
    method: 'PATCH',
    body: JSON.stringify({ completed }),
    ...(timeoutMs ? { timeoutMs } : {}),
  });
}

export function completeTodo(token: string, id: number, timeoutMs?: number): Promise<TodoItem> {
  return setTodoCompleted(token, id, true, timeoutMs);
}
