import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createTokenStore } from './tokenStore';
import { SESSION_TOKEN_KEY } from './storageKeys';

const TOKEN_KEY = SESSION_TOKEN_KEY;
const legacy = {
  get: () => AsyncStorage.getItem(TOKEN_KEY),
  set: (value: string) => AsyncStorage.setItem(TOKEN_KEY, value),
  remove: () => AsyncStorage.removeItem(TOKEN_KEY),
};
const secure = Platform.OS === 'web' ? null : {
  get: () => SecureStore.getItemAsync(TOKEN_KEY),
  set: (value: string) => SecureStore.setItemAsync(TOKEN_KEY, value),
  remove: () => SecureStore.deleteItemAsync(TOKEN_KEY),
};

// Native builds use the platform keystore; web retains its existing storage behavior.
const store = createTokenStore(legacy, secure);
export const getSessionToken = store.get;
export const saveSessionToken = store.set;
export const removeSessionToken = store.remove;
