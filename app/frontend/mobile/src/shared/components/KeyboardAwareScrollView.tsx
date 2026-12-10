import React, { forwardRef, useEffect, useState } from 'react';
import { Keyboard, Platform, ScrollView } from 'react-native';
import type { ScrollViewProps } from 'react-native';

/**
 * 带键盘避让的 ScrollView。
 *
 * 目的：输入框获取焦点、键盘弹出时，让输入框不被键盘遮住。
 *
 * - iOS：ScrollView 自带 automaticallyAdjustKeyboardInsets，系统自动调整内边距。
 * - Android：系统 adjustResize 会压缩窗口，但 ScrollView 内容较长时底部输入框
 *   仍可能落在可视区之外；这里按键盘高度补一段底部内边距，
 *   使内容可继续滚动到可视区域。
 */
export const KeyboardAwareScrollView = forwardRef<React.ComponentRef<typeof ScrollView>, ScrollViewProps>(function KeyboardAwareScrollView(
  { contentContainerStyle, ...rest },
  ref,
) {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', event => setInset(event.endCoordinates?.height ?? 0));
    const hide = Keyboard.addListener('keyboardDidHide', () => setInset(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  return (
    <ScrollView
      ref={ref}
      {...rest}
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      keyboardShouldPersistTaps={rest.keyboardShouldPersistTaps ?? 'handled'}
      contentContainerStyle={[contentContainerStyle, inset > 0 && { paddingBottom: inset }]}
    />
  );
});
