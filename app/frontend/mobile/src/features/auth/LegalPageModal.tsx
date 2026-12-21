import { inkStrong } from '../../shared/styles/theme';
import React from 'react';
import { Modal, Platform, Pressable, SafeAreaView, StatusBar as NativeStatusBar, Text, View, useWindowDimensions } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { LegalWebView } from '../../shared/components/LegalWebView';
import { PageTransition } from '../../shared/components/PageTransition';
import { styles } from '../../shared/styles/appStyles';
import { LEGAL_PAGE_TITLES, LEGAL_PAGE_URLS } from './legalPages';
import type { LegalPage } from './legalPages';

type Props = { page: LegalPage | null; onClose: () => void; variant?: 'full' | 'card' };

/** 登录前（卡片）与登录后（整屏）共用同一份法律文本弹层。 */
export function LegalPageModal({ page, onClose, variant = 'full' }: Props) {
  const { width } = useWindowDimensions();
  if (variant === 'card') {
    return <Modal visible={page !== null} transparent animationType="fade" statusBarTranslucent={Platform.OS === 'android'} onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(0,0,0,0.38)' }}><SafeAreaView style={[styles.legalWebSafe, { flex: 0, height: '85%', borderRadius: 22, overflow: 'hidden' }]}>
        <View style={styles.legalWebHeader}><Pressable onPress={onClose} hitSlop={10} style={styles.legalWebBack}><Text style={{ fontSize: 24, color: inkStrong }}>‹</Text></Pressable><Text style={styles.legalWebTitle}>{page ? LEGAL_PAGE_TITLES[page] : ''}</Text><View style={styles.legalWebBack} /></View>
        {page && <LegalWebView key={page} url={LEGAL_PAGE_URLS[page]} />}
      </SafeAreaView></View>
    </Modal>;
  }
  return <Modal visible={page !== null} animationType="none" statusBarTranslucent={Platform.OS === 'android'} onRequestClose={onClose}>
    <SafeAreaView style={[styles.legalWebSafe, { paddingTop: Platform.OS === 'android' ? NativeStatusBar.currentHeight ?? 24 : 0 }]}>
      <View style={styles.legalWebHeader}><Pressable onPress={onClose} hitSlop={10} style={styles.legalWebBack}><Text style={{ fontSize: 24, color: inkStrong }}>‹</Text></Pressable><Text style={styles.legalWebTitle}>{page ? LEGAL_PAGE_TITLES[page] : ''}</Text><View style={styles.legalWebBack} /></View>
      {page && <PageTransition routeKey={`legal-${page}`} direction="forward" screenWidth={width} style={{ flex: 1 }}><LegalWebView key={page} url={LEGAL_PAGE_URLS[page]} /></PageTransition>}
    </SafeAreaView>
  </Modal>;
}
