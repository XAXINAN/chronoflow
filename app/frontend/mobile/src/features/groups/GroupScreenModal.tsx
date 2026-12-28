import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { Animated, Easing, Modal, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { TRANSITION_DURATION } from '../../shared/domain/transition';
import * as theme from '../../shared/styles/theme';

export type GroupScreenModalHandle = {
  close: (afterClose?: () => void) => void;
};

type Props = {
  children: React.ReactNode;
  onClose: () => void;
  onHardwareBack?: () => void;
  backgroundColor?: string;
};

/**
 * 群组全屏子页统一使用与 App 其他模块一致的横向推拉转场。
 * 关闭时先播放退出动画，再通知调用方卸载，避免系统 Modal 默认的纵向弹起。
 */
export const GroupScreenModal = forwardRef<GroupScreenModalHandle, Props>(function GroupScreenModal(
  { children, onClose, onHardwareBack, backgroundColor = theme.paper },
  ref,
) {
  const { width } = useWindowDimensions();
  const screenWidth = Math.max(1, width || 1);
  const progress = useRef(new Animated.Value(1)).current;
  const animation = useRef<Animated.CompositeAnimation | null>(null);
  const closing = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    closing.current = false;
    progress.setValue(1);
    const anim = Animated.timing(progress, {
      toValue: 0,
      duration: TRANSITION_DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.current = anim;
    anim.start();
    return () => { anim.stop(); };
  }, [progress]);

  const close = useCallback((afterClose?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    animation.current?.stop();
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: TRANSITION_DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.current = anim;
    anim.start(({ finished }) => {
      if (finished) (afterClose ?? onCloseRef.current)();
      else closing.current = false;
    });
  }, [progress]);

  useImperativeHandle(ref, () => ({ close }), [close]);

  const translateX = useMemo(() => progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, screenWidth],
  }), [progress, screenWidth]);

  const handleBack = useCallback(() => {
    if (onHardwareBack) onHardwareBack();
    else close();
  }, [close, onHardwareBack]);

  return <Modal
    visible
    transparent
    animationType="none"
    statusBarTranslucent={Platform.OS === 'android'}
    onRequestClose={handleBack}
  >
    <View style={styles.viewport}>
      <Animated.View style={[styles.page, { backgroundColor, transform: [{ translateX }] }]}>
        {children}
      </Animated.View>
    </View>
  </Modal>;
});

const styles = StyleSheet.create({
  viewport: { flex: 1 },
  page: { flex: 1, overflow: 'hidden' },
});
