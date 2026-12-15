import { useEffect, useRef, type RefObject } from 'react';

// Moves focus to the element once `active` becomes true, but only when focus was lost to
// <body> (for example because the previous view unmounted), so it never steals real focus.
export function useFocusWhen<T extends HTMLElement>(active: boolean): RefObject<T> {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (active && (document.activeElement === document.body || document.activeElement === null)) {
      ref.current?.focus();
    }
  }, [active]);
  return ref;
}
