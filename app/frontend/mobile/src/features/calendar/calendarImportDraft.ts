import type { EventItem, TodoItem, Recurrence } from '../../shared/models/api';
import { addDays, dateKey, localInput } from './schedule';

type Place = { name: string; latitude: number; longitude: number } | null;
export function eventImportHasChanges(event: EventItem, draft: { title: string; startAt: string; notes: string; placeText: string; address: string; place: Place; repeat: boolean; repeatEvery: string; repeatUnit: Recurrence['unit']; endType: Recurrence['end_type']; endValue: string }): boolean {
  if (draft.title !== event.title || draft.startAt !== localInput(new Date(event.start_at)) || draft.notes !== (event.notes ?? '') || draft.placeText !== (event.place_name ?? '') || draft.address !== (event.address ?? '')) return true;
  if ((draft.place?.latitude ?? null) !== (event.latitude ?? null) || (draft.place?.longitude ?? null) !== (event.longitude ?? null)) return true;
  const recurrence = event.recurrence;
  if (draft.repeat !== Boolean(recurrence)) return true;
  if (recurrence) {
    const initialEndType = recurrence.end_type === 'count' ? 'count' : 'date';
    const initialEndValue = recurrence.end_type === 'date' ? String(recurrence.end_value) : recurrence.end_type === 'count' ? String(recurrence.end_value || 10) : dateKey(addDays(new Date(localInput(new Date(event.start_at))), 7));
    if (Number(draft.repeatEvery) !== recurrence.interval || draft.repeatUnit !== recurrence.unit || draft.endType !== initialEndType || String(draft.endValue) !== initialEndValue) return true;
  }
  return false;
}
export function todoImportHasChanges(todo: TodoItem, draft: { title: string; dueAt: Date | null; place: Place }): boolean {
  const due = todo.due_at ? new Date(todo.due_at).getTime() : null;
  const hasPlace = todo.place_name != null && todo.latitude != null && todo.longitude != null;
  return draft.title !== todo.title || (draft.dueAt?.getTime() ?? null) !== due || (draft.place?.name ?? null) !== (hasPlace ? todo.place_name : null) || (draft.place?.latitude ?? null) !== (hasPlace ? todo.latitude : null) || (draft.place?.longitude ?? null) !== (hasPlace ? todo.longitude : null);
}
