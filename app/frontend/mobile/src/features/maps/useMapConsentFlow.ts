import { useCallback, useState } from 'react';
import type { MapEntry } from '../../shared/domain/mapConsent';
import type { MapConsentApi } from './MapConsentContext';

type MapConsentFlowDeps = {
  mapConsent: MapConsentApi;
  openMap: (entry: MapEntry) => void;
  requestMapPrompt: () => void;
};

/**
 * 地图同意的申请 / 同意后重试流程。AppContent 只注入「同意后打开哪个地图入口」
 * 与「何时弹同意说明」，不在这里写 request / accept 的判定逻辑。
 */
export function useMapConsentFlow({ mapConsent, openMap, requestMapPrompt }: MapConsentFlowDeps) {
  const [mapEntry, setMapEntry] = useState<MapEntry>('calendar-picker');

  const requestMap = useCallback(async (entry: MapEntry) => {
    const decision = await mapConsent.request(entry);
    if (decision.action === 'open') {
      openMap(entry);
      return;
    }
    setMapEntry(entry);
    requestMapPrompt();
  }, [mapConsent, openMap, requestMapPrompt]);

  const acceptMapConsent = useCallback(() => {
    void mapConsent.accept().then(() => openMap(mapEntry));
  }, [mapConsent, openMap, mapEntry]);

  return { requestMap, acceptMapConsent };
}
