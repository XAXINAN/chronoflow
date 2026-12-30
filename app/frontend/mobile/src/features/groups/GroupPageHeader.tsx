import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { inkStrong } from '../../shared/styles/theme';
import { groupStyles as gs } from './groupStyles';

type Props = {
  title: string;
  onBack: () => void;
  rightIcon?: React.ComponentProps<typeof MaterialDesignIcons>['name'];
  rightLabel?: string;
  onRightPress?: () => void;
  rightDisabled?: boolean;
};

export function GroupPageHeader({ title, onBack, rightIcon, rightLabel, onRightPress, rightDisabled }: Props) {
  return <View style={gs.pageHeader}>
    <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="返回" style={gs.headerButton}>
      <MaterialDesignIcons name="chevron-left" size={27} color={inkStrong} />
    </Pressable>
    <Text style={gs.pageHeaderTitle}>{title}</Text>
    {onRightPress && (rightIcon || rightLabel) ? <Pressable
      onPress={onRightPress}
      disabled={rightDisabled}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={rightLabel || '更多操作'}
      style={[gs.headerButton, rightDisabled && { opacity: 0.4 }]}
    >
      {rightIcon ? <MaterialDesignIcons name={rightIcon} size={23} color={inkStrong} /> : null}
      {!rightIcon && rightLabel ? <Text style={gs.headerActionText}>{rightLabel}</Text> : null}
    </Pressable> : <View style={gs.headerButton} />}
  </View>;
}

export function GroupAvatar({ name, url, size = 48 }: { name?: string | null; url?: string | null; size?: number }) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => { setFailed(false); }, [url]);
  if (url && !failed) {
    return <Image source={{ uri: url }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: Math.min(16, size * 0.3), backgroundColor: '#eef1ee' }} />;
  }
  return <View style={[gs.heroAvatar, { width: size, height: size, borderRadius: Math.min(16, size * 0.3) }]}>
    <Text style={[gs.heroAvatarText, { fontSize: Math.max(16, Math.round(size * 0.42)) }]}>{(name || '群').trim().slice(0, 1)}</Text>
  </View>;
}

export function GroupSourceBadge({ name, todo = false }: { name?: string | null; todo?: boolean }) {
  return <View style={[gs.badge, todo && gs.badgeTodo]}>
    <Text style={[gs.badgeText, todo && gs.badgeTodoText]} numberOfLines={1}>{name || '群组'}</Text>
  </View>;
}
