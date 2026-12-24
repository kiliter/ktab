import { useEffect, useRef, type RefObject } from 'react';

/**
 * Attaches outside-click (`mousedown`) and `Escape` dismissal listeners ONLY when `active` is true,
 * keeping 0 global document/window listener overhead when popovers/dropdowns are closed.
 */
export function useDismissibleLayer(
  active: boolean,
  containerRefs: ReadonlyArray<RefObject<HTMLElement | null>>,
  onDismiss: () => void
): void {
  const refsRef = useRef(containerRefs);
  refsRef.current = containerRefs;
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    if (!active) return;

    const onPointerDownOutside = (e: MouseEvent) => {
      const node = e.target as Node | null;
      if (!node) return;
      for (const ref of refsRef.current) {
        if (ref.current?.contains(node)) return;
      }
      dismissRef.current();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        dismissRef.current();
      }
    };

    document.addEventListener('mousedown', onPointerDownOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDownOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active]);
}
