import React, { useEffect } from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Optional pinned header rendered above the scrollable body (shrink-0). */
  header?: React.ReactNode;
  /** Optional pinned footer rendered below the scrollable body (shrink-0). */
  footer?: React.ReactNode;
  backdropClassName?: string;
  panelClassName?: string;
  bodyClassName?: string;
}

/**
 * Shared crystal-glass & champagne-gold modal shell with Escape-key dismissal and outside-click handling.
 *
 * ARCHITECTURAL CONTRACT:
 * Any scrollable modal MUST pin its header & footer using either the `header`/`footer` slots
 * or an explicit `flex flex-col overflow-hidden` + `flex-1 min-h-0 overflow-y-auto` body layout.
 * NEVER apply `overflow-y-auto` to the outer panel when a modal contains header/footer action bars.
 */
export const ModalShell: React.FC<Props> = ({
  open,
  onClose,
  children,
  header,
  footer,
  backdropClassName = 'bg-[#14110E]/34 items-center justify-center p-4',
  panelClassName = '',
  bodyClassName = 'flex-1 min-h-0 overflow-y-auto ktab-scroll',
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const hasStructuredSlots = header !== undefined || footer !== undefined;

  return (
    <div
      className={`fixed inset-0 z-[70] flex ${backdropClassName}`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative glass-modal rounded-3xl animate-card-enter ${
          hasStructuredSlots ? 'flex flex-col overflow-hidden' : ''
        } ${panelClassName}`}
      >
        {hasStructuredSlots ? (
          <>
            {header && <div className="shrink-0">{header}</div>}
            <div className={bodyClassName}>{children}</div>
            {footer && <div className="shrink-0">{footer}</div>}
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );
};
