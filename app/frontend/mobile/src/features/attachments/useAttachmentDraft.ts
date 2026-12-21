import { useRef, useState } from 'react';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { AttachmentItem } from '../../shared/models/api';
import {
  ATTACHMENT_MAX_COUNT,
  attachmentDraftKey,
  attachmentLimitMessage,
  createPendingAttachment,
  isPendingAttachment,
  remainingAttachmentSlots,
} from '../../shared/domain/attachments';
import type { DraftAttachment } from '../../shared/domain/attachments';
import type { PickedAttachment } from '../../shared/services/attachments';
import {
  attachmentErrorMessage,
  captureAttachmentPhoto,
  deleteUnboundAttachment,
  pickAttachmentDocuments,
  pickAttachmentImages,
  uploadPendingAttachments,
  uploadPickedAttachments,
} from '../../shared/services/attachments';

type AttachmentSource = 'images' | 'camera' | 'documents';

/**
 * 日程与待办共用的附件草稿状态：选择/拍照/文档、上传、会话隔离、保存前补传和回滚删除。
 * 控制器只负责把它们接到具体业务保存流程。
 */
export function useAttachmentDraft(token: string | null, savedAttachments?: readonly AttachmentItem[]) {
  const Alert = useAppDialog();
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [attachmentProgress, setAttachmentProgress] = useState<string | null>(null);
  const attachmentBusyRef = useRef(false);
  const attachmentSession = useRef(0);
  const savedRef = useRef(savedAttachments);
  savedRef.current = savedAttachments;

  async function addAttachments(source: AttachmentSource) {
    if (!token || attachmentBusyRef.current) return;
    const session = attachmentSession.current;
    if (attachments.length >= ATTACHMENT_MAX_COUNT) {
      Alert.alert('附件数量已达上限', attachmentLimitMessage());
      return;
    }
    try {
      const remaining = remainingAttachmentSlots(attachments.length);
      let picked: Awaited<ReturnType<typeof pickAttachmentImages>>;
      if (source === 'images') picked = await pickAttachmentImages(remaining);
      else if (source === 'documents') picked = await pickAttachmentDocuments(remaining);
      else {
        const photo = await captureAttachmentPhoto();
        picked = photo ? [photo] : [];
      }
      if (!picked.length) return;
      attachmentBusyRef.current = true;
      setAttachmentBusy(true);
      setAttachmentProgress(`上传中 0/${picked.length}`);
      const result = await uploadPickedAttachments(token, picked,
        (current, total) => setAttachmentProgress(`上传中 ${current}/${total}`));
      if (session === attachmentSession.current) {
        setAttachments(current => [...current, ...result.added].slice(0, ATTACHMENT_MAX_COUNT));
      }
      if (result.failures.length) {
        Alert.alert('部分附件上传失败', result.failures
          .map(item => `${item.name}：${item.message}`).join('\n'));
      }
    } catch (error) {
      Alert.alert('添加附件失败', attachmentErrorMessage(error));
    } finally {
      attachmentBusyRef.current = false;
      setAttachmentBusy(false);
      setAttachmentProgress(null);
    }
  }

  async function addQuickAttachments(picked: PickedAttachment[]): Promise<{ picked: PickedAttachment; id: number }[]> {
    if (!token || attachmentBusyRef.current || !picked.length) return [];
    const session = attachmentSession.current;
    const selected = picked.slice(0, remainingAttachmentSlots(attachments.length));
    if (!selected.length) { Alert.alert('附件数量已达上限', attachmentLimitMessage()); return []; }
    attachmentBusyRef.current = true;
    setAttachmentBusy(true);
    try {
      const accepted: { picked: PickedAttachment; id: number }[] = [];
      for (let i = 0; i < selected.length; i += 1) {
        setAttachmentProgress(`上传中 ${i + 1}/${selected.length}`);
        const result = await uploadPickedAttachments(token, [selected[i]]);
        if (session !== attachmentSession.current) {
          for (const item of result.added) void deleteUnboundAttachment(token, item.id);
          break;
        }
        setAttachments(current => [...current, ...result.added].slice(0, ATTACHMENT_MAX_COUNT));
        if (result.added.length) accepted.push({ picked: selected[i], id: result.added[0].id });
        if (result.failures.length) Alert.alert('附件上传失败', `${selected[i].name}：${result.failures[0].message}`);
      }
      return accepted;
    } finally {
      attachmentBusyRef.current = false;
      setAttachmentBusy(false);
      setAttachmentProgress(null);
    }
  }

  function removeAttachment(item: DraftAttachment) {
    setAttachments(current => current.filter(existing => attachmentDraftKey(existing) !== attachmentDraftKey(item)));
    if (isPendingAttachment(item)) return;
    const alreadySaved = (savedRef.current ?? []).some(existing => existing.id === item.id);
    if (token && !alreadySaved) void deleteUnboundAttachment(token, item.id);
  }

  /** 系统分享的截图先留在本地草稿，保存时再上传；断网也不会丢原图。 */
  function addSharedAttachment(picked: PickedAttachment) {
    const session = attachmentSession.current;
    const pending = createPendingAttachment(picked);
    setAttachments(current => session === attachmentSession.current && current.length < ATTACHMENT_MAX_COUNT
      ? [...current, pending].slice(0, ATTACHMENT_MAX_COUNT)
      : current);
  }

  /** 保存前补传本地附件；失败会保留原图并阻止关闭编辑页。 */
  async function resolvePendingAttachments(): Promise<DraftAttachment[] | null> {
    if (!token || !attachments.some(isPendingAttachment)) return attachments;
    const session = attachmentSession.current;
    const pendingCount = attachments.filter(isPendingAttachment).length;
    attachmentBusyRef.current = true;
    setAttachmentBusy(true);
    setAttachmentProgress(`上传附件 0/${pendingCount}`);
    try {
      const result = await uploadPendingAttachments(token, attachments,
        (current, total) => setAttachmentProgress(`上传附件 ${current}/${total}`));
      if (session !== attachmentSession.current) return null;
      setAttachments(result.attachments);
      if (!result.complete) {
        Alert.alert('附件上传失败', `${result.failures
          .map(item => `${item.name}：${item.message}`).join('\n')}\n\n原图已保留为本地附件，请联网后重试保存。`);
        return null;
      }
      return result.attachments;
    } catch (error) {
      if (session === attachmentSession.current) Alert.alert('附件上传失败', `${attachmentErrorMessage(error)}\n\n原图已保留，请稍后重试保存。`);
      return null;
    } finally {
      attachmentBusyRef.current = false;
      if (session === attachmentSession.current) {
        setAttachmentBusy(false);
        setAttachmentProgress(null);
      }
    }
  }

  /** 切换新建/编辑/关闭时重置草稿，并让进行中的旧上传结果失效。 */
  function resetAttachments(next: DraftAttachment[] = []) {
    attachmentSession.current += 1;
    setAttachments(next);
    setAttachmentBusy(false);
    setAttachmentProgress(null);
    attachmentBusyRef.current = false;
  }

  return {
    attachments,
    attachmentBusy,
    attachmentProgress,
    addAttachments,
    addQuickAttachments,
    addSharedAttachment,
    removeAttachment,
    resolvePendingAttachments,
    resetAttachments,
  };
}
