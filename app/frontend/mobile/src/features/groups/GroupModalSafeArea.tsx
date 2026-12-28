import React from 'react';
import { Platform, StatusBar as NativeStatusBar, StyleProp, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Android 的 React Native SafeAreaView 不会处理状态栏；群组全屏 Modal 脱离
 * AppContent 的外层 padding 后，必须自己补上状态栏和安全区高度。
 */
export function GroupModalSafeArea({ children, style }: Props) {
  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? NativeStatusBar.currentHeight ?? 0 : 0,
  );
  return <View style={[style, { paddingTop: topInset, paddingBottom: insets.bottom }]}>
    {children}
  </View>;
}
