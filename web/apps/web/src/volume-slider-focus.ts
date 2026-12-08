// SPDX-License-Identifier: MPL-2.0

import { useEffect, type RefObject } from "react";

// A person's volume slider's focus (volume-row.tsx PersonSlider), heard on the slider around its
// range.

/**
 * Tells onFocusChange as the slider takes the browser's focus and loses it, heard as it bubbles from
 * the range inside; nothing where onFocusChange is not given.
 */
export function useSliderFocusHeard(
  sliderRef: RefObject<HTMLElement | null>,
  onFocusChange: ((isFocused: boolean) => void) | undefined,
): void {
  useEffect(() => {
    const slider = sliderRef.current;
    if (slider === null || onFocusChange === undefined) {
      return undefined;
    }
    const focused = (): void => {
      onFocusChange(true);
    };
    const blurred = (): void => {
      onFocusChange(false);
    };
    slider.addEventListener("focusin", focused);
    slider.addEventListener("focusout", blurred);
    return () => {
      slider.removeEventListener("focusin", focused);
      slider.removeEventListener("focusout", blurred);
    };
  }, [sliderRef, onFocusChange]);
}
