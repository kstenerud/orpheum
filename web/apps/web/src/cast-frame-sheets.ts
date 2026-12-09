// SPDX-License-Identifier: MPL-2.0

/**
 * The scrub-bar sheets a cast's frame cuts its pictures from (cast-frame.tsx), each loaded apart from
 * any element drawn, and its width known once it has.
 */

import { useEffect, useState } from "react";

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
  // Asked for, and its width read if the browser holds it, as it is first wanted: state, since an
  // image's load changes it with no drawing (D650 §3); its load later sets widths.
  const [opened, setOpened] = useState(() => sheetOpened(wanted));
  if (opened.wanted !== wanted) {
    setOpened(() => sheetOpened(wanted));
  }
  const { asked, heldWidth } = opened;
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

/** A sheet asked for as a frame first wanted it, and its width then if the browser held it. */
interface SheetOpened {
  readonly wanted: string | undefined;
  readonly asked: HTMLImageElement | undefined;
  readonly heldWidth: number | undefined;
}

/** Asks for the sheet at wanted, if any, and reads its width if the browser already holds it. */
function sheetOpened(wanted: string | undefined): SheetOpened {
  if (wanted === undefined) {
    return { wanted, asked: undefined, heldWidth: undefined };
  }
  const asked = sheetAskedFor(wanted);
  const heldWidth = asked.complete && asked.naturalWidth > 0 ? asked.naturalWidth : undefined;
  return { wanted, asked, heldWidth };
}

/** Asks the browser for the sheet at url, apart from any element drawn. */
function sheetAskedFor(url: string): HTMLImageElement {
  const image = new Image();
  image.onload = () => heardBy.get(image)?.();
  image.src = url;
  return image;
}
