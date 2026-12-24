import { useEffect, useRef } from 'react';

/**
 * Move keyboard/screen-reader focus into a modal when it opens (and when
 * `focusKey` changes, e.g. StatusModals switching pause -> reward -> end).
 * Attach the returned ref to the role="dialog" element with tabIndex={-1}.
 * Closing stays with the existing controls/Escape handling in App.
 */
export function useDialogFocus<T extends HTMLElement>(focusKey?: unknown) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [focusKey]);

  return ref;
}
