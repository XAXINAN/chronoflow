import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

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
export function useConfirmDialog() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((result: ConfirmResult) => void) | null>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  const confirm = useCallback((next: ConfirmOptions) => new Promise<ConfirmResult>(resolve => {
    // 已有未决弹窗时先结算掉，避免 Promise 悬挂。
    resolver.current?.(null);
    resolver.current = resolve;
    previouslyFocused.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOptions(next);
  }), []);

  const settle = useCallback((result: ConfirmResult) => {
    setOptions(null);
    const resolve = resolver.current;
    resolver.current = null;
    resolve?.(result);
    previouslyFocused.current?.focus?.();
    previouslyFocused.current = null;
  }, []);

  const node = options ? (
    <ConfirmModal
      options={options}
      onCancel={() => settle(null)}
      onConfirm={result => settle(result)}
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
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);

  const reasonOk = !options.requireReason || reason.trim().length >= 2;
  const typedOk = !options.typedConfirmation || typed.trim() === options.typedConfirmation;
  const canConfirm = reasonOk && typedOk;

  const submit = () => {
    if (!canConfirm) return;
    onConfirm(options.requireReason ? { reason: reason.trim() } : {});
  };

  // Esc 关闭 + 焦点陷阱。
  useEffect(() => {
    const node = dialogRef.current;
    firstInputRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCancel(); return; }
      if (event.key !== 'Tab' || !node) return;
      const focusable = node.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [onCancel]);

  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onCancel(); }}>
    <div
      className="edit-modal compact"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby={options.body ? 'confirm-dialog-body' : undefined}
    >
      <div className="modal-head">
        <div><h2 id="confirm-dialog-title">{options.title}</h2></div>
        <button type="button" className="icon-button" aria-label="关闭" onClick={onCancel}>×</button>
      </div>

      {!!options.body && <div id="confirm-dialog-body" className="confirm-body">{options.body}</div>}

      {options.requireReason && <label>
        {options.reasonLabel ?? '原因（必填，将写入审计）'}
        <input
          ref={firstInputRef}
          value={reason}
          onChange={event => setReason(event.target.value)}
          placeholder={options.reasonPlaceholder ?? '请说明操作原因，至少 2 个字符'}
          maxLength={200}
          aria-invalid={!reasonOk}
        />
      </label>}

      {!!options.typedConfirmation && <label>
        请输入「{options.typedConfirmation}」以确认
        <input
          ref={options.requireReason ? undefined : firstInputRef}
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
    </div>
  </div>;
}
