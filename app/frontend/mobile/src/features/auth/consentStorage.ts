import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AGE_GROUP_KEY,
  CHILD_PRIVACY_CONSENT_KEY,
  LEGAL_CONSENT_KEY,
  MAP_CONSENT_KEY,
} from '../../shared/services/storageKeys';
import { LEGAL_POLICY_VERSION } from './legalPages';

export const AGE_CONFIRMED_STORAGE_VALUE = '12plus';

type StoredConsent = { version?: string; ageGroup?: string };

function parseConsent(value: string | null): StoredConsent | null {
  try {
    return JSON.parse(value || 'null') as StoredConsent | null;
  } catch {
    return null;
  }
}

/** 启动时一次性读取本地同意状态，版本必须与当前政策版本一致。 */
export async function readStoredConsent(): Promise<{ policyAccepted: boolean; ageConfirmed: boolean }> {
  const [consentValue, ageValue] = await Promise.all([
    AsyncStorage.getItem(LEGAL_CONSENT_KEY),
    AsyncStorage.getItem(AGE_GROUP_KEY),
  ]);
  const consent = parseConsent(consentValue);
  return {
    policyAccepted: consent?.version === LEGAL_POLICY_VERSION,
    ageConfirmed: ageValue === AGE_CONFIRMED_STORAGE_VALUE,
  };
}

export async function storePolicyAcceptance(): Promise<void> {
  await AsyncStorage.setItem(LEGAL_CONSENT_KEY, JSON.stringify({
    version: LEGAL_POLICY_VERSION,
    ageGroup: AGE_CONFIRMED_STORAGE_VALUE,
    acceptedAt: new Date().toISOString(),
  }));
}

export async function storeAgeConfirmation(): Promise<void> {
  await AsyncStorage.setItem(AGE_GROUP_KEY, AGE_CONFIRMED_STORAGE_VALUE);
}

export async function removeAgeConfirmation(): Promise<void> {
  await AsyncStorage.removeItem(AGE_GROUP_KEY);
}

export async function clearAgeAndChildConsent(): Promise<void> {
  await AsyncStorage.multiRemove([CHILD_PRIVACY_CONSENT_KEY, AGE_GROUP_KEY]);
}

export async function clearConsentStorage(): Promise<void> {
  await AsyncStorage.multiRemove([LEGAL_CONSENT_KEY, CHILD_PRIVACY_CONSENT_KEY, AGE_GROUP_KEY]);
}

export async function clearMapConsentStorage(): Promise<void> {
  await AsyncStorage.removeItem(MAP_CONSENT_KEY);
}
