import { useCallback } from 'react';
import type { SharedImage } from '../../shared/domain/sharedImage';
import type { RouteInput } from '../../shared/domain/routes';

type IncomingShareFlowDeps = {
  token: string | null;
  navigateToRoute: (route: RouteInput) => void;
  openEventDraft: () => void;
  addEventSharedAttachment: (shared: SharedImage) => void;
  openTodoDraft: () => void;
  addTodoSharedAttachment: (shared: SharedImage) => void;
};

/**
 * 分享入口的业务分发：把收到的图片按用户选择路由到「新建日程 / 新建待办」，
 * 并作为附件挂到对应草稿。AppContent 只注入各 controller 的入口，不写分发逻辑。
 */
export function useIncomingShareFlow({
  token,
  navigateToRoute,
  openEventDraft,
  addEventSharedAttachment,
  openTodoDraft,
  addTodoSharedAttachment,
}: IncomingShareFlowDeps) {
  const handle = useCallback((kind: 'event' | 'todo', shared: SharedImage) => {
    if (!token) return;
    navigateToRoute({ tab: kind === 'event' ? '日历' : '待办' });
    if (kind === 'event') {
      openEventDraft();
      addEventSharedAttachment(shared);
    } else {
      openTodoDraft();
      addTodoSharedAttachment(shared);
    }
  }, [token, navigateToRoute, openEventDraft, addEventSharedAttachment, openTodoDraft, addTodoSharedAttachment]);

  return {
    onEvent: useCallback((shared: SharedImage) => { void handle('event', shared); }, [handle]),
    onTodo: useCallback((shared: SharedImage) => { void handle('todo', shared); }, [handle]),
  };
}
