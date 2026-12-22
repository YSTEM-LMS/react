import { ReactNode, useEffect, useRef } from "react";
import { cn } from "../../../../core/utils/cn";

type PopupIcon = "success" | "error" | "loading";

interface LessonPopupProps {
  title: string;
  message?: string;
  icon?: PopupIcon;
  // Rendered between the message and the action button (e.g. a progress bar).
  children?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  // Fade the popup out and let clicks reach the board underneath.
  fading?: boolean;
  passThrough?: boolean;
}

function PopupIconSvg({ icon }: { icon: PopupIcon }) {
  if (icon === "loading") {
    return (
      <svg width="80" height="80" viewBox="0 0 120 120" aria-hidden="true" className="block animate-spin motion-reduce:animate-none">
        <circle cx="60" cy="60" r="54" fill="none" className="stroke-primary" strokeWidth="6" strokeDasharray="250 90" />
      </svg>
    );
  }
  if (icon === "success") {
    return (
      <svg width="80" height="80" viewBox="0 0 120 120" aria-hidden="true" className="block">
        <circle cx="60" cy="60" r="54" fill="none" className="stroke-primary" strokeWidth="6" />
        <path d="M35 60 L55 80 L85 40" fill="none" className="stroke-primary" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width="80" height="80" viewBox="0 0 120 120" aria-hidden="true" className="block">
      <circle cx="60" cy="60" r="54" fill="none" className="stroke-red" strokeWidth="6" />
      <path d="M40 40 L80 80" fill="none" className="stroke-red" strokeWidth="8" strokeLinecap="round" />
      <path d="M80 40 L40 80" fill="none" className="stroke-red" strokeWidth="8" strokeLinecap="round" />
    </svg>
  );
}

// The lesson overlay's modal messages (loading, success, error, instructions).
// Dialogs with a button get role="dialog", move focus to that button when they
// open and give it back when they close. Loading popups have no button, so they
// are a polite status region instead of a dialog.
export function LessonPopup({
  title,
  message,
  icon,
  children,
  actionLabel,
  onAction,
  fading = false,
  passThrough = false,
}: LessonPopupProps) {
  const actionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    actionRef.current?.focus();
    return () => {
      if (previous && document.contains(previous)) previous.focus();
    };
  }, []);

  const isDialog = Boolean(actionLabel);
  const titleId = `lesson-popup-${title.replace(/\W+/g, "-").toLowerCase()}`;

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px]",
        fading && "opacity-0 transition-opacity duration-500 motion-reduce:transition-none",
        passThrough && "pointer-events-none"
      )}
    >
      <div
        role={isDialog ? "dialog" : "status"}
        aria-modal={isDialog && !passThrough ? true : undefined}
        aria-labelledby={isDialog ? titleId : undefined}
        className={cn(
          "w-[min(90vw,420px)] rounded-[24px] border-[3px] border-dark bg-light px-6 py-8 text-center shadow-[8px_8px_0_rgba(31,31,31,0.15)]",
          passThrough && "pointer-events-auto"
        )}
      >
        {icon && <div className="mb-4 flex justify-center"><PopupIconSvg icon={icon} /></div>}
        <p id={titleId} className="text-2xl font-black text-dark">{title}</p>
        {message && <p className="mt-2 text-base text-gray">{message}</p>}
        {children}
        {actionLabel && (
          <button
            ref={actionRef}
            type="button"
            onClick={onAction}
            className="mt-5 min-h-[44px] w-full rounded-md bg-primary px-4 py-3 text-base font-bold text-dark transition hover:brightness-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark focus-visible:ring-offset-2"
          >
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}
