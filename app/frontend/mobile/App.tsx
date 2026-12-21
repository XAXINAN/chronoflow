import React, { useState } from 'react';
import { Platform } from 'react-native';
import { ShareIntentProvider } from 'expo-share-intent';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppDialogProvider } from './src/shared/components/AppDialog';
import { AppContent } from './src/app/AppContent';
import { MapConsentProvider } from './src/features/maps/MapConsentProvider';

/** iOS 的分享扩展通过 expo-share-intent 提供，Provider 必须在所有业务组件之前。 */
function ShareProvider({ children }: { children: React.ReactNode }) {
  return Platform.OS === 'ios'
    ? <ShareIntentProvider>{children}</ShareIntentProvider>
    : <>{children}</>;
}

export default function App() {
  const [sessionGeneration, setSessionGeneration] = useState(0);
  const [skipSessionRestore, setSkipSessionRestore] = useState(false);
  return <ShareProvider><SafeAreaProvider><AppDialogProvider><MapConsentProvider><AppContent key={sessionGeneration} skipSessionRestore={skipSessionRestore} onSessionCleared={skip => { setSkipSessionRestore(skip); setSessionGeneration(value => value + 1); }} /></MapConsentProvider></AppDialogProvider></SafeAreaProvider></ShareProvider>;
}
