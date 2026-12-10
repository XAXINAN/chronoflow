import React from 'react';
import { WebView } from 'react-native-webview';
import { styles } from '../styles/appStyles';

export function LegalWebView({ url }: { url: string }) {
  return <WebView source={{ uri: url }} originWhitelist={['https://*']} style={styles.legalWebView} />;
}
