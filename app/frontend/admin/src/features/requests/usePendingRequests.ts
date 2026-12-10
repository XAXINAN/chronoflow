import { useEffect, useState } from 'react';
import { api } from '../../shared/services/api';
import type { JoinRequestRow } from '../../shared/models/api';

export function usePendingRequests(token: string) {
  const [pending, setPending] = useState(0);
  useEffect(() => {
    let active = true;
    api.get<{ items: JoinRequestRow[] }>('/tenant/join-requests?status=pending')
      .then(result => { if (active) setPending(result.items.length); })
      .catch(() => { /* The review page displays its own loading errors. */ });
    return () => { active = false; };
  }, [token]);
  return { pending, setPending };
}
