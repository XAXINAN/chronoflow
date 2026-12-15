import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MAP_CONSENT_KEY, MAP_CONSENT_VALUE, decideMapEntry, parseMapConsent } from './mapConsent';
import type { MapEntry, MapEntryDecision } from './mapConsent';

/**
 * 地图同意的唯一状态源。
 *
 * 日历与待办的所有地图 / 搜索入口都调用 `request()`；未同意时返回 prompt，
 * 由界面展示统一的第三方数据处理说明。`accept()` 写入本地，`withdraw()` 用于
 * 退出登录、撤回隐私同意等场景，撤回后再次进入会重新说明。
 */
export function useMapConsent() {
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

  /** 进入某个地图入口前调用；首次进入时先读一次本地值，避免误弹说明。 */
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
    try { await AsyncStorage.removeItem(MAP_CONSENT_KEY); } catch { /* 清理失败时下次启动仍按本地旧值判断 */ }
  }, []);

  return { accepted, request, accept, withdraw };
}
