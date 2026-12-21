import * as themeTokens from '../styles/theme';
import React from 'react';
import { Image, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { styles } from '../styles/appStyles';

/** 默认头像：无上传头像时显示的人像剪影 */
export function DefaultAvatar({ size = 34 }: { size?: number }) {
  return <MaterialDesignIcons name="account" size={size} color={themeTokens.avatarIcon} />;
}

/**
 * 账号头像。
 *
 * 后端 GET /auth/me 返回 avatar_url（私有 OSS 的短有效签名地址）。
 * 无头像或签名地址过期时回退到默认䢤影。
 */
export function UserAvatar({
  url,
  size = 34,
  boxSize,
  radius,
}: {
  url?: string | null;
  size?: number;
  boxSize?: number;
  /** 圆角半径。默认按尺寸推算为圆角方形（与微信头像一致）。 */
  radius?: number;
}) {
  const [failed, setFailed] = React.useState(false);
  const box = boxSize ?? size;
  // 圆角方形：半径取尺寸的约 22%，不超过 12，避免小头像变成圆形。
  const corner = radius ?? Math.min(12, Math.round(box * 0.22));

  React.useEffect(() => { setFailed(false); }, [url]);

  if (!url || failed) {
    return (
      <View style={[styles.avatarFallback, { width: box, height: box, borderRadius: corner }]}>
        <DefaultAvatar size={size} />
      </View>
    );
  }

  return (
    <Image
      source={{ uri: url }}
      onError={() => setFailed(true)}
      style={{ width: box, height: box, borderRadius: corner, backgroundColor: themeTokens.surfaceGreenTint3 }}
      accessibilityIgnoresInvertColors
    />
  );
}
