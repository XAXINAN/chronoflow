import React, { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppDialogProvider } from './src/shared/components/AppDialog';
import { AppContent } from './src/app/AppContent';

export default function App() {
  const [sessionGeneration, setSessionGeneration] = useState(0);
  const [skipSessionRestore, setSkipSessionRestore] = useState(false);
  return <SafeAreaProvider><AppDialogProvider><AppContent key={sessionGeneration} skipSessionRestore={skipSessionRestore} onSessionCleared={skip => { setSkipSessionRestore(skip); setSessionGeneration(value => value + 1); }} /></AppDialogProvider></SafeAreaProvider>;
}
