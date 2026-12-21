import { type ReactNode, useEffect, useId, useRef } from 'react';

type ModalProps = {
  title: ReactNode;
  eyebrow?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  compact?: boolean;
  describedBy?: string;
};

const FOCUSABLE_SELECTOR = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const openModals: string[] = [];

/** 共享模态框：遮罩、标题、关闭按钮、焦点管理、Esc 与焦点陷阱集中在这里。 */
export function Modal({ title, eyebrow, children, onClose, busy = false, compact = false, describedBy }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const modalId = useId();
  const titleId = useId();

  useEffect(() => {
    openModals.push(modalId);
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const firstInput = dialog?.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled]), select:not([disabled])');
    const firstFocusable = dialog?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    (firstInput ?? firstFocusable ?? dialog)?.focus();
    return () => {
      const index = openModals.lastIndexOf(modalId);
      if (index >= 0) openModals.splice(index, 1);
      previouslyFocused?.focus?.();
    };
  }, [modalId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const onKeyDown = (event: KeyboardEvent) => {
      if (openModals[openModals.length - 1] !== modalId) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!busy) onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [busy, modalId, onClose]);

  return <div className="modal-backdrop" onMouseDown={event => { if (!busy && event.target === event.currentTarget) onClose(); }}>
    <div
      className={`edit-modal${compact ? ' compact' : ''}`}
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      tabIndex={-1}
    >
      <div className="modal-head">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h2 id={titleId}>{title}</h2>
        </div>
        <button type="button" className="icon-button" aria-label="关闭" disabled={busy} onClick={onClose}>×</button>
      </div>
      {children}
    </div>
  </div>;
}
