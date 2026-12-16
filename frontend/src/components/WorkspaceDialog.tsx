import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { WorkspaceIcon } from './WorkspaceIcon';
/** Shared modal: background inertness, scroll locking, focus containment and
 * restoration. No escape/scrim dismissal while a write is pending. */
export function WorkspaceDialog({
  title,
  description,
  children,
  onClose,
  busy = false,
  wide = false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const id = useId(),
    panel = useRef<HTMLElement>(null),
    backdrop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const siblings = Array.from(document.body.children).filter(
      (node): node is HTMLElement => node instanceof HTMLElement && node !== backdrop.current,
    );
    const inert = siblings.map((node) => ({ node, was: node.inert }));
    siblings.forEach((node) => {
      node.inert = true;
    });
    if (!panel.current?.contains(document.activeElement)) {
      (
        panel.current?.querySelector<HTMLElement>('[data-autofocus]') ??
        panel.current?.querySelector<HTMLElement>('input:not([disabled]),button:not([disabled])') ??
        panel.current
      )?.focus();
    }
    return () => {
      inert.forEach(({ node, was }) => {
        node.inert = was;
      });
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return createPortal(
    <div
      ref={backdrop}
      className="ws-dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <section
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id + '-title'}
        aria-describedby={description ? id + '-description' : undefined}
        className={`ws-dialog${wide ? ' is-wide' : ''}`}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (!busy) onClose();
          }
          if (e.key === 'Tab') {
            const nodes = Array.from(
              panel.current?.querySelectorAll<HTMLElement>(
                'button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex="0"]',
              ) ?? [],
            ).filter((node) => node.getClientRects().length && node.tabIndex >= 0);
            if (!nodes.length) {
              e.preventDefault();
              panel.current?.focus();
              return;
            }
            const first = nodes[0],
              last = nodes[nodes.length - 1];
            if (
              e.shiftKey &&
              (document.activeElement === first || document.activeElement === panel.current)
            ) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }}
      >
        <header className="ws-dialog-heading">
          <div>
            <p className="workspace-eyebrow">A LITTLE MORE INTENTION</p>
            <h2 id={id + '-title'}>{title}</h2>
            {description && <p id={id + '-description'}>{description}</p>}
          </div>
          <button
            type="button"
            className="ws-icon-button"
            aria-label="Close dialog"
            disabled={busy}
            onClick={onClose}
          >
            <WorkspaceIcon name="close" />
          </button>
        </header>
        {children}
      </section>
    </div>,
    document.body,
  );
}
