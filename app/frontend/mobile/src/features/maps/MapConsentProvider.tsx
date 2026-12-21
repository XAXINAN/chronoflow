import React, { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MAP_CONSENT_KEY, MAP_CONSENT_VALUE, decideMapEntry, parseMapConsent } from '../../shared/domain/mapConsent';
import type { MapEntry, MapEntryDecision } from '../../shared/domain/mapConsent';
import { MapConsentContext } from './MapConsentContext';

/**
 * 地图同意的唯一状态源。日历、待办、批量识别等所有入口共享这个 Provider，
 * 避免各自实例化导致同意状态不同步。
 */
export function MapConsentProvider({ children }: { children: React.ReactNode }) {
  const [accepted, setAccepted] = useState(false);
  const acceptedRef = useRef(false);
  const loaded = useRef(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(MAP_CONSENT_KEY).then(value => {
      if (!active) return;
      acceptedRef.current = parseMapConsent(value);
      loaded.current = true;
      setAccepted(acceptedRef.current);
    }).catch(() => { if (active) loaded.current = true; });
    return () => { active = false; };
  }, []);

  const request = useCallback(async (entry: MapEntry): Promise<MapEntryDecision> => {
    if (!loaded.current) {
      const stored = await AsyncStorage.getItem(MAP_CONSENT_KEY).catch(() => null);
      acceptedRef.current = parseMapConsent(stored);
      loaded.current = true;
      setAccepted(acceptedRef.current);
    }
    return decideMapEntry(acceptedRef.current, entry);
  }, []);

  const accept = useCallback(async () => {
    acceptedRef.current = true;
    loaded.current = true;
    setAccepted(true);
    try { await AsyncStorage.setItem(MAP_CONSENT_KEY, MAP_CONSENT_VALUE); }
    catch { /* 本地写入失败只影响下次启动是否再次说明，不影响本次使用。 */ }
  }, []);

  const withdraw = useCallback(async () => {
    acceptedRef.current = false;
    loaded.current = true;
    setAccepted(false);
    try { await AsyncStorage.removeItem(MAP_CONSENT_KEY); } catch { /* 下次启动按旧值判断 */ }
  }, []);

  return <MapConsentContext.Provider value={{ accepted, request, accept, withdraw }}>{children}</MapConsentContext.Provider>;
}
