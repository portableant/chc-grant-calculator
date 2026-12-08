import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactElement } from 'react';

interface TooltipProps {
  content: string;
  children: ReactElement;
  position?: 'top' | 'bottom';
}

/**
 * WAI-ARIA Tooltip Pattern (WCAG 1.4.13 Content on Hover or Focus & 2.1.1 Keyboard):
 * - Opens on both pointer hover and keyboard focus
 * - Remains open while pointer is over either the trigger or the tooltip itself
 * - Dismisses cleanly on Escape without moving focus away from the trigger
 * - Links tooltip to trigger via `aria-describedby` with `role="tooltip"`
 */
export function Tooltip({ content, children, position = 'top' }: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const cancelClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 120);
  };

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelClose();
        setOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  useEffect(() => () => cancelClose(), []);

  if (!isValidElement(children)) {
    return children;
  }

  const childProps = children.props as Record<string, unknown>;
  const existingDescribedBy =
    typeof childProps['aria-describedby'] === 'string' ? childProps['aria-describedby'] : undefined;
  const describedBy = open
    ? [existingDescribedBy, id].filter(Boolean).join(' ')
    : existingDescribedBy;

  const trigger = cloneElement(children as ReactElement<Record<string, unknown>>, {
    'aria-describedby': describedBy,
    onMouseEnter: (e: unknown) => {
      cancelClose();
      setOpen(true);
      if (typeof childProps.onMouseEnter === 'function') childProps.onMouseEnter(e);
    },
    onMouseLeave: (e: unknown) => {
      scheduleClose();
      if (typeof childProps.onMouseLeave === 'function') childProps.onMouseLeave(e);
    },
    onFocus: (e: unknown) => {
      cancelClose();
      setOpen(true);
      if (typeof childProps.onFocus === 'function') childProps.onFocus(e);
    },
    onBlur: (e: unknown) => {
      cancelClose();
      setOpen(false);
      if (typeof childProps.onBlur === 'function') childProps.onBlur(e);
    },
  });

  return (
    <span className="relative inline-flex">
      {trigger}
      {open && (
        <span
          id={id}
          role="tooltip"
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          className={`absolute left-1/2 z-40 w-max max-w-[240px] -translate-x-1/2 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-white shadow-lg ${
            position === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          {content}
        </span>
      )}
    </span>
  );
}
