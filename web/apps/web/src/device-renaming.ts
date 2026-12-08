// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef, type RefObject } from "react";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

/**
 * Where focus goes as a device's name is renamed in place (your-devices.tsx): into the name's field
 * as it opens, and back to Rename as it closes by Enter, not by leaving it for another control.
 */

/**
 * Focuses Rename, in renameRef, as the field closes (isOpen turns false) where the returned function
 * was last told the close was by Enter.
 */
export function useRenameRefocused(
  isOpen: boolean,
  renameRef: RefObject<HTMLButtonElement | null>,
): (isByEnter: boolean) => void {
  const isRefocusingRef = useRef(false);
  useEffect(() => {
    if (!isOpen && isRefocusingRef.current) {
      isRefocusingRef.current = false;
      focusWithTheBrowsersRing(renameRef.current);
    }
  }, [isOpen, renameRef]);
  return (isByEnter) => {
    isRefocusingRef.current = isByEnter;
  };
}

/** Focuses the name's field, in fieldRef, as it opens. */
export function useFocusesTheNameAtOpen(fieldRef: RefObject<HTMLInputElement | null>): void {
  useEffect(() => {
    focusWithTheBrowsersRing(fieldRef.current);
  }, [fieldRef]);
}

/**
 * onClose, told once with what was typed and whether Enter closed it, though Enter's closing may blur
 * the field after.
 */
export function useClosesOnce(
  onClose: (name: string, isByEnter: boolean) => void,
): (name: string, isByEnter: boolean) => void {
  const isClosedRef = useRef(false);
  return (name, isByEnter) => {
    if (!isClosedRef.current) {
      isClosedRef.current = true;
      onClose(name, isByEnter);
    }
  };
}
