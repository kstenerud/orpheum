// SPDX-License-Identifier: MPL-2.0

/** A finger's taps and a mouse's clicks on the player's picture (D415, D407 §6), for the overlay. */

import { useEffect, useRef, useState, type RefObject } from "react";

import { isChromecastConnecting } from "./google-cast-connecting.ts";
import { useLatest } from "./latest.ts";
import { overlayShieldClass } from "./overlay-shield-hold.ts";
import { tapSlopPx } from "./range-touch.ts";
import {
  doubleTapSeekMs,
  doubleTapSeekTo,
  doubleTapWaitMs,
  tapAnswer,
  tapZoneOf,
  type TapRun,
} from "./player-overlay-state.ts";

/**
 * A tap that was not a drag: where it fell on the page, and whether it fell on a control.
 */
export interface PictureTap {
  /** Whether it fell on a control (controlSelector): a button, link, field, menu or open pop-up. */
  readonly isOnControl: boolean;
  readonly x: number;
  /** When it lifted, the clock of an event's timeStamp. */
  readonly tappedMonoMs: number;
}

/** The longest a touch may rest and be a tap, in ms: a longer one is a press, which taps nothing. */
const tapMaxMs = 500;

/**
 * How long after a touch lifts the click it makes is its tap's own, in ms: a browser sends a tap's
 * click at once, or after its own double-tap wait (300 ms) where it keeps one.
 */
const tapClickWithinMs = 700;

/** Whether a click came within a tap's click time (tapClickWithinMs) of a touch at touchMonoMs. */
function isWithinATapsClick(click: MouseEvent, touchMonoMs: number): boolean {
  return click.timeStamp - touchMonoMs <= tapClickWithinMs;
}

/** The events a TouchClock hears. */
export const touchClockEvents = ["pointerdown", "pointerup", "touchstart", "touchend"] as const;

/**
 * When the screen was last touched, by a finger or a pen, from the page's pointer and touch events
 * (touchClockEvents, its listener heard): a click soon after is the touch's (isATouchsClick),
 * whatever pointerType it carries, as some browsers give a tap's click a mouse's or none
 * (idiosyncrasies.md).
 */
export class TouchClock {
  private lastTappedMonoMs = -Infinity;

  readonly heard = (event: Event): void => {
    const isMouse = "pointerType" in event && event.pointerType === "mouse";
    if (!isMouse) {
      this.lastTappedMonoMs = event.timeStamp;
    }
  };

  isATouchsClick(click: MouseEvent): boolean {
    return isWithinATapsClick(click, this.lastTappedMonoMs);
  }
}

/**
 * Whether a click is known to be a mouse's: a PointerEvent a mouse made (pointerType "mouse"), with
 * a count (a key's click has none), and no finger or pen on the screen just before (touches), as
 * some browsers give a tap's click a mouse's pointerType or none (idiosyncrasies.md).
 */
export function isAMousesClick(event: MouseEvent, touches: TouchClock): boolean {
  const isMouse = "pointerType" in event && event.pointerType === "mouse";
  return isMouse && event.detail > 0 && !touches.isATouchsClick(event);
}

/**
 * What a tap answers as a control's, in the player: a button, a button by role (button-by-role.tsx,
 * which opens the subtitle and settings pop-ups), a link, a field, a menu, or anything inside an open
 * pop-up, the overlay's or one the page draws over the film. The overlay's own ground, its scrim and
 * the room between its rows, is the picture's: in a window as short as a phone's on its side with the
 * browser's bar showing, it lies over three quarters of the film, and a tap there must hide it as one
 * above it does (the owner, 2026-11-14, VQ249). A tap on a button by role counted as the picture's
 * hid the overlay a moment after it opened its pop-up, and the pop-up, still modal but drawn nowhere,
 * held the whole page until Back closed it (the owner, 2026-11-14).
 */
const controlSelector =
  "button, [role='button'], a, input, select, textarea, [role='menu'], dialog";

interface TouchDown {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly tappedMonoMs: number;
  readonly isHeld: boolean;
}

/**
 * Tells a finger's tap from a drag, a press and a pinch, from the pointer events a touch makes:
 * pressed notes where it came down, and lifted returns that down where it was a tap, else undefined.
 */
class TapReader {
  private down: TouchDown | undefined;

  pressed(event: PointerEvent, isHeld: boolean): void {
    // A second finger is a pinch or a spread, no tap.
    this.down =
      this.down === undefined
        ? {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            tappedMonoMs: event.timeStamp,
            isHeld,
          }
        : undefined;
  }

  lifted(event: PointerEvent): TouchDown | undefined {
    const start = this.down;
    this.down = undefined;
    const isTap =
      start?.id === event.pointerId &&
      Math.hypot(event.clientX - start.x, event.clientY - start.y) <= tapSlopPx &&
      event.timeStamp - start.tappedMonoMs <= tapMaxMs;
    return isTap ? start : undefined;
  }

  cancelled(): void {
    this.down = undefined;
  }
}

/** What the overlay gives the pointer's hook for a finger's taps. */
export interface TouchAnswers {
  /** Whether a menu is open, which a tap that comes down on the picture then only closes. */
  readonly isHeld: () => boolean;
  readonly onPictureTap: (tap: PictureTap) => void;
}

/**
 * Opens a player's controls (open) at a mouse's move, a click or a tap over the player's area
 * (overArea, where given; the whole page where not), as a
 * desktop player shows its controls, the overlay hiding them again after its time: a cast's receiver
 * on a computer showed no controls to its mouse (the owner, 2026-10-27). A move that did not change
 * the pointer's place is none (a browser may move it by itself as what lies under it changes), and a
 * click a key made (no count) is the key's, which the overlay answers as a press already. Focus
 * stays where it is. The latest open is called each time. A move elsewhere on the page, over its
 * bar or beside the player, opens nothing (D701 §5; the owner, 2026-12-13: "It should only come up
 * when you move the mouse over the video area"); it is still noted, so the first move onto the area
 * opens them. A click or a tap elsewhere on the page is the page's own too, and opens nothing (D712).
 *
 * A finger's tap is told from its click (D415): with touch given, a tap on a control opens as a
 * click does, one on the picture is touch's own (onPictureTap), none where touch.isHeld says a menu
 * was open as it came down, so the tap that closes a menu closes only it; the click a tap makes is
 * not heard twice. A mouse's click stays as it was.
 */
export function useOpensAtThePointer(
  open: () => void,
  touch?: TouchAnswers,
  overArea?: () => Element | null,
): void {
  const openRef = useLatest(open);
  const touchRef = useLatest(touch);
  const overAreaRef = useLatest(overArea);
  useEffect(() => {
    const reader = new PointerReader(
      () => {
        openRef.current();
      },
      () => touchRef.current,
      () => overAreaRef.current?.() ?? null,
    );
    document.addEventListener("pointermove", reader.moved);
    document.addEventListener("pointerdown", reader.pressed);
    document.addEventListener("pointerup", reader.lifted);
    document.addEventListener("pointercancel", reader.cancelled);
    document.addEventListener("click", reader.clicked);
    return () => {
      document.removeEventListener("pointermove", reader.moved);
      document.removeEventListener("pointerdown", reader.pressed);
      document.removeEventListener("pointerup", reader.lifted);
      document.removeEventListener("pointercancel", reader.cancelled);
      document.removeEventListener("click", reader.clicked);
    };
  }, [openRef, touchRef, overAreaRef]);
}

/** What the page's pointer events say to the overlay (useOpensAtThePointer): its listeners. */
class PointerReader {
  private lastPlace: string | undefined;
  private lastTapMonoMs = -Infinity;
  private readonly taps = new TapReader();

  constructor(
    private readonly open: () => void,
    private readonly touch: () => TouchAnswers | undefined,
    /** The player's area, the element the video fills with its bars and the overlay; null: the page. */
    private readonly area: () => Element | null,
  ) {}

  readonly moved = (event: PointerEvent): void => {
    if (event.pointerType !== "mouse") {
      return;
    }
    const place = `${String(event.screenX)},${String(event.screenY)}`;
    const isMoved = this.lastPlace !== undefined && place !== this.lastPlace;
    this.lastPlace = place;
    if (isMoved && this.isOverTheArea(event.target)) {
      this.open();
    }
  };

  private readonly isOverTheArea = (target: EventTarget | null): boolean => {
    const area = this.area();
    return area === null || (target instanceof Node && area.contains(target));
  };

  readonly pressed = (event: PointerEvent): void => {
    if (event.pointerType === "touch") {
      this.taps.pressed(event, this.touch()?.isHeld() === true);
    }
  };

  readonly lifted = (event: PointerEvent): void => {
    const tap = event.pointerType === "touch" ? this.taps.lifted(event) : undefined;
    if (tap === undefined) {
      return;
    }
    this.lastTapMonoMs = event.timeStamp;
    const target = event.target instanceof Element ? event.target : null;
    if (isOnTheShield(target) || !this.isOverTheArea(target)) {
      return;
    }
    const isOnControl = target?.closest(controlSelector) instanceof Element;
    const answers = this.touch();
    if (answers === undefined || isOnControl) {
      this.open();
    } else if (!tap.isHeld) {
      answers.onPictureTap({ isOnControl, x: event.clientX, tappedMonoMs: event.timeStamp });
    }
  };

  readonly cancelled = (): void => {
    this.taps.cancelled();
  };

  readonly clicked = (event: MouseEvent): void => {
    const isTapsClick = isWithinATapsClick(event, this.lastTapMonoMs);
    const target = event.target instanceof Element ? event.target : null;
    if (event.detail > 0 && !isTapsClick && !isOnTheShield(target) && this.isOverTheArea(target)) {
      this.open();
    }
  };
}

/** Whether a touch fell on the shield of the overlay just shown (OverlayShield), which swallows it. */
function isOnTheShield(target: Element | null): boolean {
  return target?.closest(`.${overlayShieldClass}`) instanceof Element;
}

/** How long a double-tap seek's indicator stays after the last tap, in ms, before it fades (D415 §5). */
export const seekFeedbackShownMs = 700;

/** What a double-tap seek's indicator says: the side tapped, the run's running total, and whether it shows. */
export interface SeekFeedback {
  readonly direction: -1 | 1;
  /** The seconds the run has seeked so far, always positive: 10, 20, 30. */
  readonly seconds: number;
  /** False in the fade, which keeps the last text so it can go out. */
  readonly isShown: boolean;
}

/** The indicator's state, and what a seek calls (direction, the run's total in s) to show it and start its fade. */
function useSeekFeedback(): [
  SeekFeedback | undefined,
  (direction: -1 | 1, seconds: number) => void,
] {
  const [feedback, setFeedback] = useState<SeekFeedback | undefined>(undefined);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
    },
    [],
  );
  return [
    feedback,
    (direction, seconds) => {
      setFeedback({ direction, seconds, isShown: true });
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setFeedback((last) => (last === undefined ? undefined : { ...last, isShown: false }));
      }, seekFeedbackShownMs);
    },
  ];
}

/** The seconds a run of taps has seeked: its first tap seeks nothing, each later one a step. */
function seekedBy(run: TapRun | undefined): number {
  return ((run?.count ?? 2) - 1) * (doubleTapSeekMs / 1000);
}

/** Seeks a film by a double tap's side, kept inside it (D415 §3). */
function seekByTap(video: HTMLVideoElement, direction: -1 | 1): void {
  Reflect.set(video, "currentTime", doubleTapSeekTo(video.currentTime, video.duration, direction));
}

/**
 * Answers a tap on the picture (D415): a tap shows or hides the overlay (afterPictureTap), and two
 * quick ones on the left or right third seek back or forward doubleTapSeekMs, each further quick tap
 * on that side stacking another. A tap on a side waits doubleTapWaitMs for a second before it shows
 * or hides, so a double's taps do neither; the middle third does not wait. Returns what answers a tap.
 */
export function useAnswersPictureTaps(
  videoRef: RefObject<HTMLVideoElement | null>,
  toggle: () => void,
): {
  readonly onPictureTap: (tap: PictureTap) => void;
  readonly feedback: SeekFeedback | undefined;
  /** A double-tap seek by a side's taps made off the picture (side-taps.ts): the run's count. */
  readonly seekBySide: (direction: -1 | 1, tapsInRun: number) => void;
} {
  const [feedback, noteSeek] = useSeekFeedback();
  const toggleRef = useLatest(toggle);
  const runRef = useRef<TapRun | undefined>(undefined);
  const waitRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(waitRef.current);
    },
    [],
  );
  /** Seeks the film a tap's step, said as seconds; nowhere while it goes to a TV (D570 §2). */
  const seekHere = (direction: -1 | 1, seconds: number): void => {
    const video = videoRef.current;
    if (video !== null && !isChromecastConnecting()) {
      seekByTap(video, direction);
      noteSeek(direction, seconds);
    }
  };
  const onPictureTap = (tap: PictureTap): void => {
    const video = videoRef.current;
    const width = video?.getBoundingClientRect().width ?? 0;
    const zone = tapZoneOf(tap.x, width > 0 ? width : window.innerWidth);
    const answer = tapAnswer(runRef.current, { zone, tappedMonoMs: tap.tappedMonoMs });
    runRef.current = answer.run;
    const isWaiting = waitRef.current !== undefined;
    clearTimeout(waitRef.current);
    waitRef.current = undefined;
    if (isWaiting && answer.action !== "seek") {
      toggleRef.current(); // a tap that does not go on a run: the one waiting was a lone tap
    }
    if (answer.action === "seek") {
      if (answer.direction !== undefined) {
        seekHere(answer.direction, seekedBy(answer.run));
      }
    } else if (answer.action === "toggle") {
      toggleRef.current();
    } else {
      waitRef.current = setTimeout(() => {
        waitRef.current = undefined;
        toggleRef.current();
      }, doubleTapWaitMs);
    }
  };
  const seekBySide = (direction: -1 | 1, tapsInRun: number): void => {
    seekHere(direction, (tapsInRun - 1) * (doubleTapSeekMs / 1000));
  };
  return { onPictureTap, feedback, seekBySide };
}
