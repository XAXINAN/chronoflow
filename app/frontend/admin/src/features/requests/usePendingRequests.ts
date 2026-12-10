import { useEffect, useState } from 'react';
import { api } from '../../shared/services/api';
import { pageQuery, readPage } from '../../shared/domain/pagination';
import type { JoinRequestRow } from '../../shared/models/api';

export function usePendingRequests(token: string) {
  const [pending, setPending] = useState(0);
  useEffect(() => {
    let active = true;
    // 徽标只需要总数：请求 1 条并读取 total，避免把某一页的 items.length 当成待审核总数。
    api.get<unknown>(`/tenant/join-requests?${pageQuery(1, 1, { status: 'pending' })}`)
      .then(payload => {
        if (!active) return;
        setPending(readPage<JoinRequestRow>(payload).total);
      })
      .catch(() => { /* The review page displays its own loading errors. */ });
    return () => { active = false; };
  }, [token]);
  return { pending, setPending };
}
