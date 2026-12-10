import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { styles } from '../../shared/styles/appStyles';
import { UserAvatar } from '../../shared/components/UserAvatar';

/**
 * 更换头像页（参照微信头像页）。
 *
 * 顶部展示当前头像大图；下方提供「从相册选择」「拍照」两个入口。
 * 选图后进入裁剪页，确认后才上传。
 */
export function AvatarPage(props: {
  avatarUrl?: string | null;
  busy?: boolean;
  onPickFromLibrary: () => void;
  onTakePhoto: () => void;
  onRemove: () => void;
}) {
  const { avatarUrl, busy, onPickFromLibrary, onTakePhoto, onRemove } = props;
  return (
    <View style={styles.avatarPage}>
      <View style={styles.avatarHero}>
        <UserAvatar url={avatarUrl} size={96} boxSize={112} />
        <Text style={styles.avatarHeroHint}>{busy ? '上传中…' : '头像将保存到你的账号'}</Text>
      </View>

      <View style={styles.settingsActionGroupSingle}>
        <Pressable
          onPress={onPickFromLibrary}
          disabled={busy}
          style={[styles.profileMenuRow, busy && { opacity: 0.5 }]}
          accessibilityRole="button"
          accessibilityLabel="从相册选择头像"
        >
          <View style={{ width: 30 }}><MaterialDesignIcons name="image-multiple-outline" size={19} color="#20211e" /></View>
          <Text style={styles.profileMenuLabel}>从相册选择</Text>
          <MaterialDesignIcons name="chevron-right" size={22} color="#b0b0b0" />
        </Pressable>
        <Pressable
          onPress={onTakePhoto}
          disabled={busy}
          style={[styles.profileMenuRow, busy && { opacity: 0.5 }]}
          accessibilityRole="button"
          accessibilityLabel="拍照设置头像"
        >
          <View style={{ width: 30 }}><MaterialDesignIcons name="camera-outline" size={19} color="#20211e" /></View>
          <Text style={styles.profileMenuLabel}>拍照</Text>
          <MaterialDesignIcons name="chevron-right" size={22} color="#b0b0b0" />
        </Pressable>
        {avatarUrl ? (
          <Pressable
            onPress={onRemove}
            disabled={busy}
            style={[styles.profileMenuRow, styles.profileMenuRowLast, busy && { opacity: 0.5 }]}
            accessibilityRole="button"
            accessibilityLabel="移除当前头像"
          >
            <View style={{ width: 30 }}><MaterialDesignIcons name="trash-can-outline" size={19} color="#c93b32" /></View>
            <Text style={[styles.profileMenuLabel, { color: '#c93b32' }]}>移除头像</Text>
          </Pressable>
        ) : null}
      </View>

    </View>
  );
}
