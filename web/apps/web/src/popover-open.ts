// SPDX-License-Identifier: MPL-2.0

/** Whether a pop-up (popover.tsx's PopoverButton) is open, and its opening and closing told. */

import { useCallback, useState } from "react";

import { useLatest } from "./latest.ts";

/**
 * Whether the pop-up is open, and the way to open or close it, telling onOpenChange each time, as the
 * player's overlay holds its time (D407 §6).
 */
export function usePopUpOpen(onOpenChange: ((isOpen: boolean) => void) | undefined): {
  readonly isOpen: boolean;
  readonly setOpen: (isNowOpen: boolean) => void;
  readonly close: () => void;
} {
  const [isOpen, setIsOpen] = useState(false);
  const onOpenChangeRef = useLatest(onOpenChange);
  const setOpen = useCallback(
    (isNowOpen: boolean) => {
      setIsOpen(isNowOpen);
      onOpenChangeRef.current?.(isNowOpen);
    },
    [onOpenChangeRef],
  );
  const close = useCallback(() => {
    setOpen(false);
  }, [setOpen]);
  return { isOpen, setOpen, close };
}
