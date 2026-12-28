import { useRef, useState } from 'react';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { AttachmentItem } from '../../shared/models/api';
import {
  ATTACHMENT_MAX_COUNT,
  attachmentDraftKey,
  attachmentLimitMessage,
  attachmentTotalBytes,
  attachmentTotalSizeMessage,
  createPendingAttachment,
  fitAttachmentsWithinBudget,
  isPendingAttachment,
  remainingAttachmentSlots,
} from '../../shared/domain/attachments';
import type { AttachmentSource, DraftAttachment } from '../../shared/domain/attachments';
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

type UseAttachmentDraftOptions = {
  maxTotalBytes?: number;
};

/**
 * 日程与待办共用的附件草稿状态：选择/拍照/文档、上传、会话隔离、保存前补传和回滚删除。
 * 控制器只负责把它们接到具体业务保存流程。
 */
export function useAttachmentDraft(token: string | null, savedAttachments?: readonly AttachmentItem[], options: UseAttachmentDraftOptions = {}) {
  const Alert = useAppDialog();
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [attachmentProgress, setAttachmentProgress] = useState<string | null>(null);
  const attachmentBusyRef = useRef(false);
  const attachmentSession = useRef(0);
  const savedRef = useRef(savedAttachments);
  savedRef.current = savedAttachments;
  const attachmentsRef = useRef<DraftAttachment[]>([]);
  const maxTotalBytes = options.maxTotalBytes;

  function updateAttachments(next: DraftAttachment[]) {
    attachmentsRef.current = next;
    setAttachments(next);
  }

  function fitPickedWithinBudget(picked: readonly PickedAttachment[], current: readonly DraftAttachment[]): {
    accepted: PickedAttachment[];
    skipped: number;
  } {
    if (!maxTotalBytes) return { accepted: [...picked], skipped: 0 };
    return fitAttachmentsWithinBudget(picked, attachmentTotalBytes(current), item => item.size, maxTotalBytes);
  }

  async function addAttachments(source: AttachmentSource) {
    if (!token || attachmentBusyRef.current) return;
    const session = attachmentSession.current;
    const current = attachmentsRef.current;
    if (current.length >= ATTACHMENT_MAX_COUNT) {
      Alert.alert('附件数量已达上限', attachmentLimitMessage());
      return;
    }
    try {
      const remaining = remainingAttachmentSlots(current.length);
      let picked: Awaited<ReturnType<typeof pickAttachmentImages>>;
      if (source === 'images') picked = await pickAttachmentImages(remaining);
      else if (source === 'documents') picked = await pickAttachmentDocuments(remaining);
      else {
        const photo = await captureAttachmentPhoto();
        picked = photo ? [photo] : [];
      }
      if (!picked.length) return;
      const { accepted, skipped } = fitPickedWithinBudget(picked, current);
      if (!accepted.length) {
        Alert.alert('附件总大小超限', attachmentTotalSizeMessage(maxTotalBytes));
        return;
      }
      attachmentBusyRef.current = true;
      setAttachmentBusy(true);
      setAttachmentProgress(`上传中 0/${accepted.length}`);
      const result = await uploadPickedAttachments(token, accepted,
        (current, total) => setAttachmentProgress(`上传中 ${current}/${total}`));
      if (session === attachmentSession.current) {
        updateAttachments([...attachmentsRef.current, ...result.added].slice(0, ATTACHMENT_MAX_COUNT));
      }
      const notices: string[] = [];
      if (skipped) notices.push(`${skipped} 个附件超出总大小限制，未添加。`);
      if (result.failures.length) {
        notices.push(result.failures.map(item => `${item.name}：${item.message}`).join('\n'));
      }
      if (notices.length) {
        Alert.alert(result.failures.length ? '部分附件上传失败' : '部分附件未添加', notices.join('\n'));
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
    const selected = picked.slice(0, remainingAttachmentSlots(attachmentsRef.current.length));
    if (!selected.length) { Alert.alert('附件数量已达上限', attachmentLimitMessage()); return []; }
    const { accepted: allowed, skipped } = fitPickedWithinBudget(selected, attachmentsRef.current);
    if (!allowed.length) { Alert.alert('附件总大小超限', attachmentTotalSizeMessage(maxTotalBytes)); return []; }
    if (skipped) Alert.alert('部分附件未添加', `${skipped} 个附件超出总大小限制，未添加。`);
    attachmentBusyRef.current = true;
    setAttachmentBusy(true);
    try {
      const accepted: { picked: PickedAttachment; id: number }[] = [];
      for (let i = 0; i < allowed.length; i += 1) {
        setAttachmentProgress(`上传中 ${i + 1}/${allowed.length}`);
        const result = await uploadPickedAttachments(token, [allowed[i]]);
        if (session !== attachmentSession.current) {
          for (const item of result.added) void deleteUnboundAttachment(token, item.id);
          break;
        }
        updateAttachments([...attachmentsRef.current, ...result.added].slice(0, ATTACHMENT_MAX_COUNT));
        if (result.added.length) accepted.push({ picked: allowed[i], id: result.added[0].id });
        if (result.failures.length) Alert.alert('附件上传失败', `${allowed[i].name}：${result.failures[0].message}`);
      }
      return accepted;
    } finally {
      attachmentBusyRef.current = false;
      setAttachmentBusy(false);
      setAttachmentProgress(null);
    }
  }

  function removeAttachment(item: DraftAttachment) {
    updateAttachments(attachmentsRef.current.filter(existing => attachmentDraftKey(existing) !== attachmentDraftKey(item)));
    if (isPendingAttachment(item)) return;
    const alreadySaved = (savedRef.current ?? []).some(existing => existing.id === item.id);
    if (token && !alreadySaved) void deleteUnboundAttachment(token, item.id);
  }

  /** 系统分享的截图先留在本地草稿，保存时再上传；断网也不会丢原图。 */
  function addSharedAttachment(picked: PickedAttachment) {
    const session = attachmentSession.current;
    const pending = createPendingAttachment(picked);
    const current = attachmentsRef.current;
    if (maxTotalBytes && attachmentTotalBytes(current) + pending.size_bytes > maxTotalBytes) {
      Alert.alert('附件总大小超限', attachmentTotalSizeMessage(maxTotalBytes));
      return;
    }
    if (session === attachmentSession.current && current.length < ATTACHMENT_MAX_COUNT) {
      updateAttachments([...current, pending].slice(0, ATTACHMENT_MAX_COUNT));
    }
  }

  /** 保存前补传本地附件；失败会保留原图并阻止关闭编辑页。 */
  async function resolvePendingAttachments(): Promise<DraftAttachment[] | null> {
    const current = attachmentsRef.current;
    if (maxTotalBytes && attachmentTotalBytes(current) > maxTotalBytes) {
      Alert.alert('附件总大小超限', attachmentTotalSizeMessage(maxTotalBytes));
      return null;
    }
    if (!token || !current.some(isPendingAttachment)) return current;
    const session = attachmentSession.current;
    const pendingCount = current.filter(isPendingAttachment).length;
    attachmentBusyRef.current = true;
    setAttachmentBusy(true);
    setAttachmentProgress(`上传附件 0/${pendingCount}`);
    try {
      const result = await uploadPendingAttachments(token, current,
        (current, total) => setAttachmentProgress(`上传附件 ${current}/${total}`));
      if (session !== attachmentSession.current) return null;
      updateAttachments(result.attachments);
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
    updateAttachments(next);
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
