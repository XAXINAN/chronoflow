import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { MIN_REASON_LENGTH } from '../domain/validation';
import { Modal } from './modal';

export type ConfirmOptions = {
  title: string;
  /** 正文；用数组表示多段。 */
  body?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  /** 危险操作：确认按钮使用红色。 */
  danger?: boolean;
  /** 需要用户输入原因才能确认（等价于原来的 window.prompt 必填）。 */
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  /** 需要用户原样输入某个词才能确认（高危操作，例如停用主管理员）。 */
  typedConfirmation?: string;
};

export type ConfirmResult = { reason?: string } | null;

/**
 * 企业级确认弹窗。
 *
 * 替换 `window.confirm` / `window.prompt`：
 * - 可承载富文本、危险态样式、必填原因、输入名称二次确认
 * - 焦点陷阱 + Esc 关闭 + 打开后聚焦、关闭后归还焦点
 * - 支持 aria-modal / aria-labelledby / aria-describedby
 */
type ConfirmRequest = { id: number; options: ConfirmOptions };

export function useConfirmDialog() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const resolver = useRef<((result: ConfirmResult) => void) | null>(null);
  const nextId = useRef(0);

  const confirm = useCallback((next: ConfirmOptions) => new Promise<ConfirmResult>(resolve => {
    // 已有未决弹窗时先结算掉，避免 Promise 悬挂。
    resolver.current?.(null);
    resolver.current = resolve;
    // 每次确认都是独立请求：id 作为 key 强制 ConfirmModal 重新挂载，
    // 上一项操作的原因/二次确认输入不会带到新弹窗里。
    nextId.current += 1;
    setRequest({ id: nextId.current, options: next });
  }), []);

  const settle = useCallback((result: ConfirmResult) => {
    setRequest(null);
    const resolve = resolver.current;
    resolver.current = null;
    resolve?.(result);
  }, []);

  // 组件卸载时结算未决 Promise，避免调用方 await 永远悬挂。
  useEffect(() => () => {
    const resolve = resolver.current;
    resolver.current = null;
    resolve?.(null);
  }, []);

  const cancel = useCallback(() => settle(null), [settle]);
  const accept = useCallback((result: ConfirmResult) => settle(result), [settle]);

  const node = request ? (
    <ConfirmModal
      key={request.id}
      options={request.options}
      onCancel={cancel}
      onConfirm={accept}
    />
  ) : null;

  return { confirm, confirmNode: node };
}

function ConfirmModal({ options, onCancel, onConfirm }: {
  options: ConfirmOptions;
  onCancel: () => void;
  onConfirm: (result: ConfirmResult) => void;
}) {
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const bodyId = useId();

  const reasonOk = !options.requireReason || reason.trim().length >= MIN_REASON_LENGTH;
  const typedOk = !options.typedConfirmation || typed.trim() === options.typedConfirmation;
  const canConfirm = reasonOk && typedOk;

  const submit = () => {
    if (!canConfirm) return;
    onConfirm(options.requireReason ? { reason: reason.trim() } : {});
  };

  return <Modal title={options.title} compact onClose={onCancel} describedBy={options.body ? bodyId : undefined}>
    {!!options.body && <div id={bodyId} className="confirm-body">{options.body}</div>}

    {options.requireReason && <label>
      {options.reasonLabel ?? '原因（必填，将写入审计）'}
      <input
        value={reason}
        onChange={event => setReason(event.target.value)}
        placeholder={options.reasonPlaceholder ?? `请说明操作原因，至少 ${MIN_REASON_LENGTH} 个字符`}
        maxLength={200}
        aria-invalid={!reasonOk}
      />
    </label>}

    {!!options.typedConfirmation && <label>
      请输入「{options.typedConfirmation}」以确认
      <input
        value={typed}
        onChange={event => setTyped(event.target.value)}
        placeholder={options.typedConfirmation}
        autoComplete="off"
        aria-invalid={!typedOk}
      />
    </label>}

    <div className="modal-actions">
      <button type="button" className="button ghost" onClick={onCancel}>{options.cancelText ?? '取消'}</button>
      <button
        type="button"
        className={`button ${options.danger ? 'danger' : 'primary'}`}
        onClick={submit}
        disabled={!canConfirm}
      >
        {options.confirmText ?? '确认'}
      </button>
    </div>
  </Modal>;
}
