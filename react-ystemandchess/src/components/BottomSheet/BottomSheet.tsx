import React, { useEffect, useState } from "react";
import { motion, PanInfo } from "framer-motion";
import { cn } from "../../core/utils/cn";

/** Viewport width (px) below which BottomSheet renders as a bottom sheet. Matches Tailwind's `md`. */
export const BOTTOM_SHEET_BREAKPOINT = 768;

/**
 * Desktop (>= md) positioning for modal content rendered inside BottomSheet:
 * centered in the viewport above the backdrop. Apply with cn() to the content root.
 */
export const MODAL_DESKTOP_POSITION =
  "md:fixed md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:z-50 md:w-11/12 md:py-20";

interface BottomSheetProps {
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  // Allow clicks on the overlay to close (default true)
  closeOnOverlayClick?: boolean;
}

/**
 * BottomSheet component that adapts to screen size:
 * - Mobile (< 768px): slides up from bottom, full width, with swipe-to-close
 * - Desktop (>= 768px): centered modal with max width
 *
 * Usage: Conditionally mount this component. It will auto-open with animations.
 *
 * Features:
 * - Swipe down to close on mobile
 * - Escape key to close
 * - Click overlay to close (configurable)
 * - Scroll lock
 */
export function BottomSheet({
  onClose,
  children,
  className,
  closeOnOverlayClick = true,
}: BottomSheetProps) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < BOTTOM_SHEET_BREAKPOINT);

  // Check if mobile on resize
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < BOTTOM_SHEET_BREAKPOINT);
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // Lock scroll when mounted
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  // Handle keyboard escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (closeOnOverlayClick && e.target === e.currentTarget) {
      onClose();
    }
  };

  // framer-motion calls onDragEnd(event, info); the drag distance is on `info`
  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    // On mobile bottom sheet, dragging down more than 50px closes it
    if (info.offset.y > 50) {
      onClose();
    }
  };

  // Mobile Bottom Sheet
  if (isMobile) {
    return (
      <>
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleOverlayClick}
          className="fixed inset-0 z-40 bg-dark/40"
          data-testid="bottom-sheet-overlay"
        />

        {/* Sheet */}
        <motion.div
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", damping: 30, stiffness: 300 }}
          drag="y"
          dragElastic={{ top: 0, bottom: 1 }}
          onDragEnd={handleDragEnd}
          dragConstraints={{ top: 0, bottom: 0 }}
          className={cn(
            "fixed bottom-0 left-0 right-0 z-50 flex flex-col rounded-t-3xl bg-light shadow-2xl",
            className
          )}
          style={{ maxHeight: "90vh" }}
          data-testid="bottom-sheet"
        >
          {/* Handle bar */}
          <div className="flex justify-center px-4 py-2">
            <div className="h-1 w-10 rounded-full bg-borderLight" aria-hidden="true" />
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto">
            {children}
          </div>
        </motion.div>
      </>
    );
  }

  // Desktop Modal - just render children as-is, maintaining existing structure
  return (
    <>
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={handleOverlayClick}
        className="fixed inset-0 z-40 bg-dark/25"
        data-testid="modal-overlay"
      />

      {/* Modal - children render their own structure */}
      {children}
    </>
  );
}
