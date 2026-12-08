// SPDX-License-Identifier: MPL-2.0

import { useLayoutEffect, useRef, useState } from "react";

// Whether a folded text runs past its fold, measured as laid out (FoldedText).

/**
 * Whether the folded text keep is given runs past its fold. Measured as laid out, before the first
 * frame is painted, and again as its width changes: first measured as it was observed, after the
 * first paint, More came a frame late and pushed down what is under it (the late-redraws audit,
 * 2026-11-28).
 */
export function useIsPastTheFold(
  text: string,
  isOpen: boolean,
): { readonly keep: (element: HTMLElement | null) => void; readonly isPast: boolean } {
  const ref = useRef<HTMLElement | null>(null);
  const [isPast, setIsPast] = useState(false);
  useLayoutEffect(() => {
    if (ref.current === null || isOpen) {
      return undefined;
    }
    setIsPast(ref.current.scrollHeight > ref.current.clientHeight + 1);
    const element = ref.current;
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const resizes = new ResizeObserver(() => {
      setIsPast(element.scrollHeight > element.clientHeight + 1);
    });
    resizes.observe(element);
    return () => {
      resizes.disconnect();
    };
  }, [text, isOpen]);
  const keep = (element: HTMLElement | null): void => {
    ref.current = element;
  };
  return { keep, isPast };
}
