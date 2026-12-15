import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { accent, ink, line, muted, paper } from '../../shared/styles/theme';

type Props = { status: 'idle' | 'selecting' | 'recognizing' | 'complete' | 'error'; elapsed: number; error: string; onOpen: () => void; onCancel: () => void };
export function ImageRecognitionCard({ status, elapsed, error, onOpen, onCancel }: Props) {
  const position = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (status !== 'recognizing') return;
    const animation = Animated.loop(Animated.timing(position, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    animation.start(); return () => { animation.stop(); position.setValue(0); };
  }, [position, status]);
  if (status === 'recognizing') return <View style={{ padding: 15, marginTop: 12, marginBottom: 4, borderWidth: 1, borderColor: line, borderRadius: 16, backgroundColor: '#fff' }} accessibilityLabel={`纪灵正在识别，已用时${elapsed}秒`}>
    <View style={{ height: 7, borderRadius: 4, backgroundColor: paper, overflow: 'hidden' }}><Animated.View style={{ width: '35%', height: 7, borderRadius: 4, backgroundColor: accent, transform: [{ translateX: position.interpolate({ inputRange: [0, 1], outputRange: [0, 180] }) }] }} /></View>
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 11 }}><Text style={{ color: ink, fontSize: 13, flex: 1 }}>纪灵正在整理图片 · {elapsed} 秒</Text><Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel="取消图片识别" hitSlop={8}><Text style={{ color: muted, fontSize: 13 }}>取消</Text></Pressable></View>
  </View>;
  return <Pressable onPress={onOpen} disabled={status === 'selecting'} accessibilityRole="button" accessibilityLabel={status === 'complete' ? '查看识别草稿' : '让纪灵识别图片中的日程或待办'} style={{ flexDirection: 'row', alignItems: 'center', padding: 12, marginTop: 12, marginBottom: 4, borderWidth: 1, borderColor: line, borderRadius: 16, backgroundColor: '#fff' }}>
    <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: paper, alignItems: 'center', justifyContent: 'center' }}><MaterialDesignIcons name="creation" size={21} color={accent} /></View>
    <View style={{ flex: 1, marginHorizontal: 12 }}><Text style={{ color: ink, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>{status === 'complete' ? '识别完成，查看草稿' : status === 'selecting' ? '正在选择图片…' : status === 'error' ? '识别失败，点击重试' : '图片交给纪灵，日程待办一键记'}</Text>{status === 'error' && <Text style={{ color: muted, fontSize: 11, marginTop: 3 }} numberOfLines={2}>{error}</Text>}</View>
    <MaterialDesignIcons name="chevron-right" size={21} color={muted} />
  </Pressable>;
}
