import React, { useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from './AppDialog';
import { saveAttachmentImage, shareAttachmentImage } from '../services/attachmentImageActions';
import { surface } from '../styles/theme';
import { styles } from '../styles/appStyles';

type Props = {
  visible: boolean;
  uri: string | null;
  fileName: string;
  mimeType: string;
  token: string | null;
  attachmentId?: number;
  onClose: () => void;
  onImageError?: () => void;
};

/** 图片附件全屏预览；右上角提供保存、分享和关闭操作。 */
export function AttachmentImageViewer({ visible, uri, fileName, mimeType, token, attachmentId, onClose, onImageError }: Props) {
  const Alert = useAppDialog();
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);

  async function runAction(kind: 'save' | 'share') {
    if (!uri || busy) return;
    setBusy(kind);
    try {
      if (kind === 'save') await saveAttachmentImage(uri, fileName, mimeType, token, attachmentId);
      else await shareAttachmentImage(uri, fileName, mimeType, token, attachmentId);
    } catch (error) {
      Alert.alert(
        kind === 'save' ? '保存失败' : '分享失败',
        error instanceof Error ? error.message : '请稍后重试',
      );
    } finally {
      setBusy(null);
    }
  }

  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.attachmentPreviewBackdrop}>
      <View style={styles.attachmentPreviewWrap}>
        {uri ? <Image
          source={{ uri }}
          resizeMode="contain"
          style={styles.attachmentPreviewImageFill}
          onError={onImageError}
        /> : null}
      </View>
      <View style={styles.attachmentPreviewActions}>
        <Pressable
          disabled={!uri || busy !== null}
          onPress={() => void runAction('save')}
          accessibilityRole="button"
          accessibilityLabel="保存图片"
          style={[styles.attachmentPreviewAction, (!uri || busy !== null) && styles.attachmentPreviewActionDisabled]}
        >
          {busy === 'save'
            ? <ActivityIndicator size="small" color={surface} />
            : <MaterialDesignIcons name="content-save-outline" size={18} color={surface} />}
          <Text style={styles.attachmentPreviewActionText}>保存</Text>
        </Pressable>
        <Pressable
          disabled={!uri || busy !== null}
          onPress={() => void runAction('share')}
          accessibilityRole="button"
          accessibilityLabel="分享图片"
          style={[styles.attachmentPreviewAction, (!uri || busy !== null) && styles.attachmentPreviewActionDisabled]}
        >
          {busy === 'share'
            ? <ActivityIndicator size="small" color={surface} />
            : <MaterialDesignIcons name="share-variant-outline" size={18} color={surface} />}
          <Text style={styles.attachmentPreviewActionText}>分享</Text>
        </Pressable>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="关闭附件预览" style={styles.attachmentPreviewClose}>
          <MaterialDesignIcons name="close" size={20} color={surface} />
        </Pressable>
      </View>
    </View>
  </Modal>;
}
