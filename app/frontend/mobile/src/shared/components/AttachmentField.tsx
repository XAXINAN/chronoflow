import * as themeTokens from '../styles/theme';
import { inkStrong, surface } from '../styles/theme';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, Pressable, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { AttachmentItem } from '../models/api';
import {
  ATTACHMENT_MAX_COUNT,
  attachmentDraftKey,
  attachmentIconName,
  attachmentKind,
  attachmentLimitMessage,
  isPendingAttachment,
} from '../domain/attachments';
import type { AttachmentSource, DraftAttachment } from '../domain/attachments';
import { openAttachmentDocument, refreshAttachmentUrl } from '../services/attachments';
import { styles } from '../styles/appStyles';
import { useAppDialog } from './AppDialog';

type Props = {
  token: string | null;
  attachments: DraftAttachment[];
  busy: boolean;
  progress: string | null;
  maxTotalBytes?: number;
  onAdd: (source: AttachmentSource) => void;
  onRemove: (item: DraftAttachment) => void;
};

/** 单个附件的签名地址，过期或加载失败时刷新一次。 */
function useAttachmentUrl(token: string | null, item: AttachmentItem) {
  const [url, setUrl] = useState<string | null>(item.url);
  const [failed, setFailed] = useState(false);
  const refreshed = useRef(false);

  useEffect(() => {
    setUrl(item.url);
    setFailed(false);
    refreshed.current = false;
  }, [item.id, item.url]);

  async function refresh() {
    if (!token || refreshed.current) {
      setFailed(true);
      return;
    }
    refreshed.current = true;
    try {
      setUrl(await refreshAttachmentUrl(token, item.id));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return { url, failed, refresh };
}

function RemoteAttachmentThumb({ token, item }: { token: string | null; item: AttachmentItem }) {
  const { url, failed, refresh } = useAttachmentUrl(token, item);
  if (item.image && url && !failed) {
    return <Image source={{ uri: url }} style={styles.attachmentThumb} onError={() => void refresh()} />;
  }
  return <View style={styles.attachmentDocIcon}>
    <MaterialDesignIcons
      name={item.image ? 'image-off-outline' : attachmentIconName(item.content_type, item.file_name)}
      size={30}
      color={themeTokens.textTertiaryGray2}
    />
  </View>;
}

function AttachmentThumb({ token, item }: { token: string | null; item: DraftAttachment }) {
  if (!isPendingAttachment(item)) return <RemoteAttachmentThumb token={token} item={item} />;
  if (item.image) {
    return <Image source={{ uri: item.uri }} style={styles.attachmentThumb} />;
  }
  return <View style={styles.attachmentDocIcon}>
    <MaterialDesignIcons name={attachmentIconName(item.content_type, item.file_name)} size={30} color={themeTokens.textTertiaryGray2} />
  </View>;
}

export function AttachmentField({ token, attachments, busy, progress, maxTotalBytes,
  onAdd, onRemove }: Props) {
  const Alert = useAppDialog();
  const [preview, setPreview] = useState<DraftAttachment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewRefreshAttempted = useRef(false);
  const full = attachments.length >= ATTACHMENT_MAX_COUNT;

  useEffect(() => {
    setPreviewUrl(preview == null ? null : isPendingAttachment(preview) ? preview.uri : preview.url);
    previewRefreshAttempted.current = false;
  }, [preview]);

  async function openItem(item: DraftAttachment) {
    setError(null);
    if (attachmentKind(item.content_type) === 'image') {
      if (isPendingAttachment(item)) {
        setPreview(item);
        return;
      }
      if (!item.url && token) {
        try {
          setPreview({ ...item, url: await refreshAttachmentUrl(token, item.id) });
        } catch {
          setError('图片地址暂时不可用，请稍后重试。');
        }
        return;
      }
      setPreview(item);
      return;
    }
    if (isPendingAttachment(item)) {
      try {
        await Linking.openURL(item.uri);
      } catch {
        setError('本地文件暂时无法打开，请保存后再试。');
      }
      return;
    }
    if (!token) return;
    try {
      await openAttachmentDocument(token, item);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '附件暂时无法打开，请稍后重试。');
    }
  }

  async function refreshPreview() {
    if (!token || !preview || isPendingAttachment(preview) || previewRefreshAttempted.current) return;
    previewRefreshAttempted.current = true;
    try {
      setPreviewUrl(await refreshAttachmentUrl(token, preview.id));
    } catch {
      setError('图片地址已过期，请重试。');
    }
  }

  function chooseSource() {
    Alert.alert('添加附件', undefined, [
      { text: '拍照', onPress: () => onAdd('camera') },
      { text: '相册', onPress: () => onAdd('images') },
      { text: '文件', primary: true, onPress: () => onAdd('documents') },
    ]);
  }

  return <View style={styles.attachmentSection}>
    <View style={styles.attachmentSectionHeader}>
      <Text style={styles.attachmentSectionTitle}>附件</Text>
      <Pressable disabled={busy} onPress={() => full ? Alert.alert('附件数量已达上限', attachmentLimitMessage()) : chooseSource()} accessibilityRole="button" accessibilityLabel="添加附件" hitSlop={8} style={styles.attachmentAdd}>
        <MaterialDesignIcons name="plus" size={18} color={inkStrong} /><Text style={styles.attachmentAddText}>添加</Text>
      </Pressable>
    </View>
    {maxTotalBytes ? <Text style={styles.attachmentHint}>最多 {ATTACHMENT_MAX_COUNT} 个，附件总大小不超过 {Math.floor(maxTotalBytes / (1024 * 1024))}MB</Text> : null}
    {attachments.map(item => <View key={attachmentDraftKey(item)} style={styles.attachmentRow}>
      <Pressable onPress={() => void openItem(item)} accessibilityRole="button" accessibilityLabel={`查看附件：${item.file_name}`} style={styles.attachmentRowMain}>
        <AttachmentThumb token={token} item={item} />
        <Text style={styles.attachmentName} numberOfLines={1}>{item.file_name}</Text>
      </Pressable>
      <Pressable onPress={() => onRemove(item)} disabled={busy} hitSlop={8} accessibilityRole="button" accessibilityLabel={`移除附件：${item.file_name}`} style={styles.attachmentRemove}>
        <MaterialDesignIcons name="close" size={20} color={themeTokens.textLabelMuted} />
      </Pressable>
    </View>)}
    {busy && <Text style={styles.attachmentBusy}>{progress || '附件上传中…'}</Text>}
    {error && <Text style={styles.attachmentError}>{error}</Text>}

    <Modal visible={preview != null} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
      <View style={styles.attachmentPreviewBackdrop}>
        {previewUrl && <Image source={{ uri: previewUrl }} resizeMode="contain"
          style={styles.attachmentPreviewImage} onError={() => void refreshPreview()} />}
        <Pressable onPress={() => setPreview(null)} accessibilityRole="button" accessibilityLabel="关闭附件预览"
          style={styles.attachmentPreviewClose}>
          <MaterialDesignIcons name="close" size={20} color={surface} />
        </Pressable>
      </View>
    </Modal>
  </View>;
}
