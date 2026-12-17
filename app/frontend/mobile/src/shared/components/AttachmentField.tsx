import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { AttachmentItem } from '../models/api';
import {
  ATTACHMENT_MAX_COUNT,
  attachmentDraftKey,
  attachmentKind,
  formatFileSize,
  isPendingAttachment,
} from '../domain/attachments';
import type { DraftAttachment } from '../domain/attachments';
import { openAttachmentDocument, refreshAttachmentUrl } from '../services/attachments';
import { styles } from '../styles/appStyles';
import { useAppDialog } from './AppDialog';

type Props = {
  token: string | null;
  attachments: DraftAttachment[];
  busy: boolean;
  progress: string | null;
  onAddImages: () => void;
  onTakePhoto: () => void;
  onAddFiles: () => void;
  onRemove: (item: DraftAttachment) => void;
  /** 隐藏内置操作按钮，由调用方在别处（如待办 chip 行）渲染。 */
  hideActions?: boolean;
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
      name={item.image ? 'image-off-outline' : 'file-document-outline'}
      size={30}
      color="#8a8a8a"
    />
  </View>;
}

function AttachmentThumb({ token, item }: { token: string | null; item: DraftAttachment }) {
  if (!isPendingAttachment(item)) return <RemoteAttachmentThumb token={token} item={item} />;
  if (item.image) {
    return <Image source={{ uri: item.uri }} style={styles.attachmentThumb} />;
  }
  return <View style={styles.attachmentDocIcon}>
    <MaterialDesignIcons name="file-document-outline" size={30} color="#8a8a8a" />
  </View>;
}

export function AttachmentField({ token, attachments, busy, progress,
  onAddImages, onTakePhoto, onAddFiles, onRemove, hideActions = false }: Props) {
  const Alert = useAppDialog();
  const [preview, setPreview] = useState<DraftAttachment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewRefreshAttempted = useRef(false);
  const full = attachments.length >= ATTACHMENT_MAX_COUNT;
  const disabled = busy || full;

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

  return <View>
    {attachments.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.attachmentList}>
      {attachments.map(item => <View key={attachmentDraftKey(item)} style={styles.attachmentChip}>
        <Pressable onPress={() => void openItem(item)} accessibilityRole="button"
          accessibilityLabel={`查看附件：${item.file_name}`} style={styles.attachmentChipMain}>
          <AttachmentThumb token={token} item={item} />
          <Text style={styles.attachmentName} numberOfLines={1}>{item.file_name}</Text>
          <Text style={styles.attachmentMeta}>
            {attachmentKind(item.content_type) === 'image' ? '图片' : '文件'} · {formatFileSize(item.size_bytes)}
            {isPendingAttachment(item) ? ' · 待上传' : ''}
          </Text>
        </Pressable>
        <Pressable onPress={() => onRemove(item)} disabled={busy} hitSlop={8}
          accessibilityRole="button" accessibilityLabel={`移除附件：${item.file_name}`}
          style={styles.attachmentRemove}>
          <MaterialDesignIcons name="close" size={13} color="#ffffff" />
        </Pressable>
      </View>)}
    </ScrollView>}

    {!hideActions && <View style={styles.attachmentActions}>
      <Pressable disabled={disabled} accessibilityRole="button"
        accessibilityLabel="添加图片附件"
        onPress={() => Alert.alert('添加图片', '选择图片来源', [
          { text: '从相册选择', onPress: onAddImages },
          { text: '拍照', onPress: onTakePhoto },
          { text: '取消', style: 'cancel' },
        ])}
        style={[styles.attachmentAction, disabled && { opacity: 0.4 }]}>
        <MaterialDesignIcons name="image-multiple-outline" size={20} color="#555555" />
        <Text style={styles.attachmentActionText}>添加图片</Text>
      </Pressable>
      <Pressable onPress={onAddFiles} disabled={disabled} accessibilityRole="button"
        accessibilityLabel="添加文档附件" style={[styles.attachmentAction, disabled && { opacity: 0.4 }]}>
        <MaterialDesignIcons name="file-document-outline" size={20} color="#555555" />
        <Text style={styles.attachmentActionText}>添加文件</Text>
      </Pressable>
    </View>}
    {busy && <Text style={styles.attachmentBusy}>{progress || '附件上传中…'}</Text>}
    {full && !busy && <Text style={styles.attachmentBusy}>最多添加 {ATTACHMENT_MAX_COUNT} 个附件</Text>}
    {error && <Text style={styles.attachmentError}>{error}</Text>}

    <Modal visible={preview != null} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
      <View style={styles.attachmentPreviewBackdrop}>
        {previewUrl && <Image source={{ uri: previewUrl }} resizeMode="contain"
          style={styles.attachmentPreviewImage} onError={() => void refreshPreview()} />}
        <Pressable onPress={() => setPreview(null)} accessibilityRole="button" accessibilityLabel="关闭附件预览"
          style={styles.attachmentPreviewClose}>
          <MaterialDesignIcons name="close" size={20} color="#ffffff" />
        </Pressable>
      </View>
    </Modal>
  </View>;
}
