// SPDX-License-Identifier: MPL-2.0

import { use, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { isOnTelevision, isTouchPointer } from "./input-mode.ts";
import { PlayerTracksContext } from "./player-tracks-context.ts";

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
 * The clear space kept between the page's caption of a plain subtitle (D612) and the scrub bar under
 * it (the owner, 2026-12-03: a caption of two lines touched the bar's top). A justified constant, in
 * px. None in a phone's layout, where the bar's own room for a finger already stands between them and
 * the gap besides read as too far (the owner, 2026-12-03: "a little closer to the scrub bar").
 */
const captionGapPx = 16;

/**
 * The share of a stage heightPx high its rows liftPx high cover, with the gap gapPx a caption keeps
 * above them; undefined while either is unknown.
 */
export function coveredShareOf(
  liftPx: number,
  heightPx: number,
  gapPx: number,
): number | undefined {
  return liftPx > 0 && heightPx > 0 ? Math.min(1, (liftPx + gapPx) / heightPx) : undefined;
}

/** The gap a caption keeps above the overlay's rows, in px: captionGapPx, and none in a phone's layout. */
export function captionGapOf(isPhone: boolean): number {
  return isPhone ? 0 : captionGapPx;
}

/** The custom property the overlay's measured height sets on its stage, which lifts what lies above it. */
const overlayLiftProperty = "--player-overlay-lift";

/**
 * The stage's property holding the share of its height the overlay's rows cover from its bottom, a
 * number: JASSUB's layer is drawn smaller by it, from the stage's top, so its lines stand above the
 * rows and none leaves the stage (D657).
 */
const overlayCoveredProperty = "--player-overlay-covered";

/**
 * The stage's property holding how far the overlay's top row reaches down from the overlay's top, in
 * px, measured as it is drawn: a phone's ⏮ ⟲ ⏯ ⟳ ⏭ stand midway between it and the scrub bar
 * (player-overlay.css), which a phone on its side, its picture short, needs (the owner, 2026-11-23:
 * "In landscape mode, the middle buttons need to be raised a bit"; they lay over the scrub bar).
 */
const overlayDropProperty = "--player-overlay-drop";

/**
 * Measures the overlay in overlayRef as it is drawn and as its stage or rows change size: the
 * height of its rows from the top row to its bottom, set on its stage as overlayLiftProperty, which
 * lifts the subtitles and the bottom-left notes above it (standards/ui.md, over the film; the fixed
 * guess it replaces left a phone's subtitles under the buttons); and whether its stage lays it out
 * as a phone's (isPhoneLayout), which it returns; and the share of the stage's height those rows
 * cover from its bottom, which lifts the page's caption of a plain subtitle above them (D612).
 * Hidden, the overlay keeps the last height.
 */
export function useOverlayMeasured(
  overlayRef: RefObject<HTMLElement | null>,
  shown: string,
): { readonly isPhone: boolean; readonly coveredShare: number } {
  const [isPhone, setIsPhone] = useState(false);
  const [coveredShare, setCoveredShare] = useState(0);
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
      const top = overlay.querySelector(".player-overlay__scrub");
      const liftPx =
        top === null ? 0 : overlay.getBoundingClientRect().bottom - top.getBoundingClientRect().top;
      if (liftPx > 0) {
        stage.style.setProperty(overlayLiftProperty, `${String(Math.ceil(liftPx))}px`);
      }
      const head = overlay.querySelector(".player-overlay__top");
      const dropPx =
        head === null
          ? 0
          : head.getBoundingClientRect().bottom - overlay.getBoundingClientRect().top;
      const drop = `${String(Math.max(0, Math.ceil(dropPx)))}px`;
      stage.style.setProperty(overlayDropProperty, drop);
      // The Play page's alert over the film's top stands under the top row too (play.css): it covered
      // the way up, which no press then reached (the owner, 2026-11-24: "below the top row").
      stage.closest<HTMLElement>(".play")?.style.setProperty(overlayDropProperty, drop);
      const box = stage.getBoundingClientRect();
      const buttons = overlay.querySelector(".player-overlay__buttons");
      const isDesktopLaidOut = overlay.getAttribute("data-layout") !== "phone";
      if (isDesktopLaidOut && buttons !== null && buttons.scrollWidth > buttons.clientWidth) {
        overflowedAtPxRef.current = Math.max(overflowedAtPxRef.current, box.width);
      }
      const isNarrow = box.width <= overflowedAtPxRef.current;
      const isPhoneNow = isNarrow || isPhoneLayout(box.width, box.height);
      const covered = coveredShareOf(liftPx, box.height, captionGapOf(isPhoneNow));
      if (covered !== undefined) {
        stage.style.setProperty(overlayCoveredProperty, String(covered));
      }
      setCoveredShare((last) => covered ?? last);
      setIsPhone(isPhoneNow);
    };
    measure();
    if (typeof ResizeObserver !== "function") {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    for (const row of overlay.querySelectorAll(".player-overlay__row")) {
      observer.observe(row);
    }
    return () => {
      observer.disconnect();
    };
  }, [overlayRef, shown]);
  return { isPhone, coveredShare };
}

/**
 * Lifts the page's caption of the chosen subtitles, a plain track's, above the overlay's rows while
 * they show, by coveredShare of the video's height, and lets it down as they hide (D612), as the
 * page's CSS lifts JASSUB's layer (player-overlay.css). Nothing to lift where the page holds no subtitles.
 */
export function useCaptionsAboveTheRows(coveredShare: number): void {
  const onCoveredBelow = use(PlayerTracksContext)?.subtitles.onCoveredBelow;
  useEffect(() => {
    onCoveredBelow?.(coveredShare);
  }, [onCoveredBelow, coveredShare]);
  useEffect(
    () => () => {
      onCoveredBelow?.(0);
    },
    [onCoveredBelow],
  );
}
