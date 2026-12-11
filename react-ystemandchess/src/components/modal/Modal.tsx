import React, { useEffect, useId, useRef } from "react";

export type ModalType = "success" | "error" | "loading" | "info";

export interface ModalProps {
  type: ModalType;
  title: string;
  message?: string;
  confirmText?: string;
  /** Called after the modal closes itself (button click). Not used for loading. */
  onConfirm?: () => void;
}

interface Props extends ModalProps {
  /** Called by the modal to close itself — pass your state setter here. */
  onClose: () => void;
}

const icons: Record<ModalType, React.ReactNode> = {
  success: (
    <div aria-hidden="true" className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center">
      <svg className="w-8 h-8 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
      </svg>
    </div>
  ),
  error: (
    <div aria-hidden="true" className="w-16 h-16 rounded-full bg-redLight flex items-center justify-center">
      <svg className="w-8 h-8 text-red" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
      </svg>
    </div>
  ),
  loading: (
    <div aria-hidden="true" className="w-16 h-16 rounded-full border-4 border-soft border-t-primary animate-spin" />
  ),
  info: (
    <div aria-hidden="true" className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center">
      <svg className="w-8 h-8 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M21 12a8 8 0 01-11.5 7.2L3 21l1.8-6.5A8 8 0 1121 12z" />
      </svg>
    </div>
  ),
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const Modal: React.FC<Props> = ({
  type,
  title,
  message,
  confirmText = "OK",
  onConfirm,
  onClose,
}) => {
  const uid = useId();
  const titleId = `${uid}-title`;
  const messageId = `${uid}-message`;
  const dialogRef = useRef<HTMLDivElement>(null);
  // Captured during the first render, before autoFocus moves focus into the dialog.
  const previouslyFocusedRef = useRef<HTMLElement | null>(
    typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null
  );
  // Keep the latest callbacks in refs so the key handler is attached once and
  // a parent re-render never re-runs the focus setup below.
  const onCloseRef = useRef(onClose);
  const onConfirmRef = useRef(onConfirm);
  onCloseRef.current = onClose;
  onConfirmRef.current = onConfirm;

  // Remember what had focus, lock page scroll behind the dialog, and give
  // focus back when it closes.
  useEffect(() => {
    const previouslyFocused = previouslyFocusedRef.current;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    // The loading modal has no button, so focus the dialog itself.
    if (!dialogRef.current?.contains(document.activeElement)) {
      dialogRef.current?.focus();
    }
    return () => {
      document.body.style.overflow = overflow;
      previouslyFocused?.focus?.();
    };
  }, []);

  // ESC dismisses non-loading modals; Tab stays inside the dialog.
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && type !== "loading") {
        onCloseRef.current();
        onConfirmRef.current?.();
        return;
      }
      if (e.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) {
        e.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (!dialog.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [type]);

  const handleConfirm = () => {
    onClose();
    onConfirm?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-dark/50"
    >
      <div
        ref={dialogRef}
        role={type === "error" ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        aria-busy={type === "loading" || undefined}
        tabIndex={-1}
        className="bg-light w-full max-w-sm rounded-2xl shadow-xl p-8 flex flex-col items-center gap-5 motion-reduce:animate-none animate-modal-in focus:outline-none"
      >
        {icons[type]}

        <h2 id={titleId} className="text-xl font-bold text-dark text-center">
          {title}
        </h2>

        {message && (
          <p id={messageId} className="text-sm text-gray text-center leading-relaxed">{message}</p>
        )}

        {type !== "loading" && (
          <button
            type="button"
            className="btn-green w-full mt-1 min-h-[44px]"
            onClick={handleConfirm}
            autoFocus
          >
            {confirmText}
          </button>
        )}
      </div>
    </div>
  );
};

export default Modal;
