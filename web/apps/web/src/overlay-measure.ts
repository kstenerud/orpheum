// SPDX-License-Identifier: MPL-2.0

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import { isOnTelevision, isTouchPointer } from "./input-mode.ts";

/**
 * The shorter side under which an overlay's stage is laid out as a phone's, in CSS px, where the
 * pointer is a finger (player-spec, on a touch phone): under it, previous, the steps, play and next
 * stand in the picture's middle. The shorter side, so a phone on its side, whose overlay row would
 * not fit at its width either, keeps the phone's layout and a tablet does not. A justified
 * constant, a layout's breakpoint.
 */
const phoneOverlaySidePx = 600;

/**
 * Whether a finger presses on this device: its pointer a finger's, and it no television. A Fire TV's
 * Silk says its pointer is coarse and its page is 540 px high, so its overlay was laid out as a
 * phone's, the steps and play in the picture's middle, where a remote's arrows found them in no
 * order (the owner, 2026-11-28: "it moves to unexpected positions when pressing directions").
 */
function isHeldByAFinger(): boolean {
  return isTouchPointer() && !isOnTelevision();
}

/**
 * Whether an overlay whose stage is widthPx by heightPx is laid out as a phone's
 * (phoneOverlaySidePx); a stage of no height yet is read by its width alone.
 */
function isPhoneLayout(
  widthPx: number,
  heightPx: number,
  isTouch: boolean = isHeldByAFinger(),
): boolean {
  const shortPx = heightPx > 0 ? Math.min(widthPx, heightPx) : widthPx;
  return isTouch && shortPx > 0 && shortPx < phoneOverlaySidePx;
}

/**
 * The least room between the full-screen row's centred transport and its right-hand group, in px,
 * under which the way back leaves the row for above the timeline (P7). A justified constant, the
 * ruling's own figure.
 */
const transportClearancePx = 16;

/**
 * Whether a buttons' row rowPx wide is too narrow for the way back at its left (P6, P7): its
 * transport (leadingPx wide) centred, the right-hand group (trailingPx) would come within
 * transportClearancePx of it. Both groups' natural widths, which neither layout changes, so the
 * answer does not depend on the layout it chooses.
 */
export function isBackAboveTheTimeline(
  rowPx: number,
  leadingPx: number,
  trailingPx: number,
): boolean {
  return trailingPx + transportClearancePx > (rowPx - leadingPx) / 2;
}

/** The custom property the overlay's measured height sets on its stage, which lifts what lies above it. */
const overlayLiftProperty = "--player-overlay-lift";

/**
 * The stage's property holding how far the overlay's top row reaches down from the overlay's top, in
 * px, measured as it is drawn: a phone's ⏮ ⟲ ⏯ ⟳ ⏭ stand midway between it and the scrub bar
 * (player-overlay.css), which a phone on its side, its picture short, needs (the owner, 2026-11-23:
 * "In landscape mode, the middle buttons need to be raised a bit"; they lay over the scrub bar).
 */
const overlayDropProperty = "--player-overlay-drop";

/** Sets overlayLiftProperty and overlayDropProperty on stage, measured from overlay as drawn. */
function setLiftAndDrop(overlay: HTMLElement, stage: HTMLElement): void {
  const top = overlay.querySelector(".player-overlay__scrub");
  const liftPx =
    top === null ? 0 : overlay.getBoundingClientRect().bottom - top.getBoundingClientRect().top;
  if (liftPx > 0) {
    stage.style.setProperty(overlayLiftProperty, `${String(Math.ceil(liftPx))}px`);
  }
  const head = overlay.querySelector(".player-overlay__top");
  const dropPx =
    head === null ? 0 : head.getBoundingClientRect().bottom - overlay.getBoundingClientRect().top;
  const drop = `${String(Math.max(0, Math.ceil(dropPx)))}px`;
  stage.style.setProperty(overlayDropProperty, drop);
  // The Play page's alert over the film's top stands under the top row too (play.css): it covered
  // the way up, which no press then reached (the owner, 2026-11-24: "below the top row").
  stage.closest<HTMLElement>(".play")?.style.setProperty(overlayDropProperty, drop);
}

/**
 * Whether overlay's buttons' row is short of room for the way back at its left
 * (isBackAboveTheTimeline), or undefined where it draws no row to measure.
 */
function isRowShortOf(overlay: HTMLElement): boolean | undefined {
  const buttons = overlay.querySelector(".player-overlay__buttons");
  const leading = overlay.querySelector(".player-controls__leading");
  const trailing = overlay.querySelector(".player-controls__trailing");
  if (buttons === null || leading === null || trailing === null || buttons.clientWidth <= 0) {
    return undefined;
  }
  return isBackAboveTheTimeline(
    buttons.clientWidth,
    leading.getBoundingClientRect().width,
    trailing.getBoundingClientRect().width,
  );
}

/**
 * Measures the overlay in overlayRef as it is drawn and as its stage or rows change size: the
 * height of its rows from the top row to its bottom, set on its stage as overlayLiftProperty, which
 * lifts the bottom-left notes above it (standards/ui.md, over the film); and whether its stage lays it out
 * as a phone's (isPhoneLayout), and whether the way back stands above the timeline (isBackAbove: a
 * phone's always, P8; elsewhere where the buttons' row is short of room, isBackAboveTheTimeline,
 * measured afresh each time, not remembered as the phone's overflow is), which it returns. The
 * subtitles stay where they stand (D701 §4). Hidden, the overlay keeps the last height and answers.
 */
export function useOverlayMeasured(
  overlayRef: RefObject<HTMLElement | null>,
  shown: string,
): { readonly isPhone: boolean; readonly isBackAbove: boolean } {
  const [isPhone, setIsPhone] = useState(false);
  const [isRowShort, setIsRowShort] = useState(false);
  // The stage's width at which the overlay's buttons last ran past its end, laid out as a desktop's:
  // under it the overlay takes the phone's layout whatever the pointer (the owner, 2026-11-23: a
  // narrowed browser's buttons ran off its right), and back over it the desktop's again.
  const overflowedAtPxRef = useRef(0);
  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const stage = overlay?.parentElement;
    if (overlay === null || stage === null || stage === undefined) {
      return undefined;
    }
    const measure = (): void => {
      setLiftAndDrop(overlay, stage);
      const box = stage.getBoundingClientRect();
      const buttons = overlay.querySelector(".player-overlay__buttons");
      const isDesktopLaidOut = overlay.getAttribute("data-layout") !== "phone";
      if (isDesktopLaidOut && buttons !== null && buttons.scrollWidth > buttons.clientWidth) {
        overflowedAtPxRef.current = Math.max(overflowedAtPxRef.current, box.width);
      }
      const isNarrow = box.width <= overflowedAtPxRef.current;
      setIsPhone(isNarrow || isPhoneLayout(box.width, box.height));
      const isShort = isRowShortOf(overlay);
      if (isShort !== undefined) {
        setIsRowShort(isShort);
      }
    };
    measure();
    if (typeof ResizeObserver !== "function") {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    // The right-hand group too, which grows as the pill or Talk comes without its row changing size.
    for (const part of overlay.querySelectorAll(
      ".player-overlay__row, .player-controls__trailing",
    )) {
      observer.observe(part);
    }
    return () => {
      observer.disconnect();
    };
    // Measured again as the way back leaves the row or comes into it, which resizes nothing observed:
    // a row with it first overflows to its left, unseen by scrollWidth, and only the row without it
    // shows that it runs past the end (a computer 440 wide).
  }, [overlayRef, shown, isRowShort]);
  return { isPhone, isBackAbove: isPhone || isRowShort };
}
