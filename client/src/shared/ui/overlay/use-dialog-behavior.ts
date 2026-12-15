import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { getDialogFocusable, lockDialogBackground, restoreDialogFocus } from './helper';

interface UseDialogBehaviorOptions {
  open: boolean;
  onClose: () => void;
}

export function useDialogBehavior({ open, onClose }: UseDialogBehaviorOptions): RefObject<HTMLElement> {
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  // The background stays inert only until the closing commit's mutations: the
  // page's layout effects may then move focus there (focus() is ignored in inert
  // subtrees). The opener is read first, because making it inert blurs it.
  useLayoutEffect(() => {
    if (!open) {
      return undefined;
    }
    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
    return lockDialogBackground(panelRef.current);
  }, [open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const previouslyFocused = previouslyFocusedRef.current;
    const panel = panelRef.current;
    // A safe action marked with data-autofocus wins over the close button.
    const preferred = panel?.querySelector<HTMLElement>('[data-autofocus]:not(:disabled)');
    const firstFocusable = panel ? getDialogFocusable(panel)[0] : undefined;
    (preferred ?? firstFocusable ?? panel)?.focus();

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || !panel) {
        return;
      }

      const focusable = getDialogFocusable(panel);
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === panel)
      ) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const keepFocusInside = (event: FocusEvent): void => {
      if (panel && !panel.contains(event.target as Node)) {
        panel.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', keepFocusInside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', keepFocusInside);
      restoreDialogFocus(previouslyFocused, panel);
    };
  }, [open]);

  return panelRef;
}
