// SPDX-License-Identifier: MPL-2.0

/**
 * The scrub-bar sheets a cast's frame cuts its pictures from (cast-frame.tsx), each loaded apart from
 * any element drawn, and its width known once it has.
 */

import { useEffect, useMemo, useState } from "react";

/** The sheets loaded, by address: each one's whole width in pixels. */
type SheetWidths = ReadonlyMap<string, number>;

/**
 * The width of the sheet at wanted once it has loaded, loaded apart when first asked for. One the
 * browser already holds (the scrub bar showed it, or a frame before this one) is known as it is
 * asked for, so its picture is in the frame's first drawing: the still showed for one drawing first,
 * of another shape than the picture (the owner, 2026-11-28).
 */
export function useSheetWidth(wanted: string | undefined): number | undefined {
  const [widths, setWidths] = useState<SheetWidths>(() => new Map());
  const asked = useMemo(() => (wanted === undefined ? undefined : sheetAskedFor(wanted)), [wanted]);
  const heldWidth =
    asked?.complete === true && asked.naturalWidth > 0 ? asked.naturalWidth : undefined;
  const sheetWidth = wanted === undefined ? undefined : (widths.get(wanted) ?? heldWidth);
  useEffect(() => {
    if (wanted === undefined || asked === undefined || sheetWidth !== undefined) {
      return undefined;
    }
    let isAsked = true;
    const loaded = (): void => {
      if (isAsked) {
        setWidths((before) => new Map(before).set(wanted, asked.naturalWidth));
      }
    };
    heardBy.set(asked, loaded);
    // It may have loaded between the drawing that asked and this.
    if (asked.complete && asked.naturalWidth > 0) {
      queueMicrotask(loaded);
    }
    return () => {
      isAsked = false;
      heardBy.delete(asked);
    };
  }, [wanted, asked, sheetWidth]);
  return sheetWidth;
}

/** Who hears each sheet asked for load: the frame that asked, while it still wants it. */
const heardBy = new WeakMap<HTMLImageElement, () => void>();

/** Asks the browser for the sheet at url, apart from any element drawn. */
function sheetAskedFor(url: string): HTMLImageElement {
  const image = new Image();
  image.onload = () => heardBy.get(image)?.();
  image.src = url;
  return image;
}
