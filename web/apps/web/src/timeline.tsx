// SPDX-License-Identifier: MPL-2.0

import "./timeline.css";

import { useRef, type CSSProperties, type JSX, type KeyboardEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { clockText } from "./date-time-text.ts"; // the one way a film's clock is written
import { fractionAlong, useTouchAnywhere } from "./range-touch.ts";
import { useShownPlace, type Place } from "./timeline-shown-place.ts";
import { useSteppedElsewhere } from "./timeline-stepped.ts";
import { ScrubPicture, scrubCellAt, shownPictureWidthPx } from "./scrub-pictures.tsx";
import type { ScrubPictures } from "@orpheum/sdk/trickplay";

/** How finely a drag along a timeline moves the film: a second. */
const dragStepMs = 1000;

/** Where the film stands and its length, "1:01 / 10:00"; where it alone while its length is not known. */
export function ClockTimes(props: {
  readonly positionMs: number;
  readonly durationMs: number;
}): JSX.Element {
  const { positionMs, durationMs } = props;
  const { language } = useTranslation().i18n;
  return (
    <span className="timeline__times">
      {durationMs > 0
        ? `${clockText(positionMs, language)} / ${clockText(durationMs, language)}`
        : clockText(positionMs, language)}
    </span>
  );
}

/** A touch anywhere along the slider seeks to there, in the drag's steps (useTouchAnywhere). */
function useTouchSeeks(
  inputRef: RefObject<HTMLInputElement | null>,
  mostMs: number,
  onSeek: (positionMs: number) => void,
): void {
  useTouchAnywhere(
    inputRef,
    (clientX, rect) =>
      Math.round((fractionAlong(clientX, rect) * mostMs) / dragStepMs) * dragStepMs,
    onSeek,
  );
}

/**
 * How far along the slider its thumb stands, 0 to 1, as the track's stylesheet reads it to draw
 * focus's ring round the thumb (timeline.css).
 */
function thumbPlace(positionMs: number, mostMs: number): CSSProperties {
  const along: CSSProperties & { readonly "--timeline-along": string } = {
    "--timeline-along": String(mostMs > 0 ? positionMs / mostMs : 0),
  };
  return along;
}

/**
 * A film's timeline (D369 §1), the one way to draw one: a slider in milliseconds from the film's
 * start to its end, and its times beside it. Each move of a drag or a press is a seek, which its
 * player makes at once (a video on this page, which shows each place) or once the moves rest (a
 * remote's, where each seek is a command to another device, as a leading player's drag is one
 * seek); positionMs is where the player shows the film, the place of a seek on its way, so the marker
 * moves at once and stays (seek-ahead.ts). A touch anywhere on it sets it where
 * the finger is, as a volume's does (range-touch.ts), Safari on an iPhone moving a slider only from
 * its thumb. On a television its Left and Right are commands, which its player answers by seeking a
 * step (arrowsAreCommandsAttribute in focus-engine.ts), not the slider's own small steps. A mouse
 * over it shows the time under the pointer above it (TimeUnderPointer); where the film has
 * scrub-bar pictures (pictures, scrub-pictures.tsx), the picture of that place above its time, and
 * the picture of the marker's place while a finger drags it or arrows step it, on it or told from
 * elsewhere (noteSteppedElsewhere), for a while after each move (steppedPictureMs). A stretch whose pictures are not made shows the time alone.
 */
export function Timeline(props: {
  /** What the slider is, in the viewer's words: its accessible name. */
  readonly label: string;
  readonly positionMs: number;
  /** The film's length; 0 while not known. */
  readonly durationMs: number;
  readonly onSeek: (positionMs: number) => void;
  readonly isDisabled?: boolean | undefined;
  /** Whether Left and Right are the player's commands rather than the slider's own steps. */
  readonly hasArrowsAsCommands?: boolean | undefined;
  /** The slider, for a player that moves focus to it or asks whether it has it. */
  readonly inputRef?: RefObject<HTMLInputElement | null> | undefined;
  /** Whether the times stand beside the slider; false where the page draws them itself (the overlay's). */
  readonly hasTimes?: boolean | undefined;
  /** The film's scrub-bar pictures made so far; none, the time alone. */
  readonly pictures?: ScrubPictures | undefined;
  /** Whether the knob is drawn; false where its viewer may not seek, a guest (D740's slice 8). */
  readonly hasKnob?: boolean | undefined;
}): JSX.Element {
  const { label, positionMs, durationMs, onSeek, isDisabled, hasArrowsAsCommands } = props;
  const { language } = useTranslation().i18n;
  const ownRef = useRef<HTMLInputElement | null>(null);
  const inputRef = props.inputRef ?? ownRef;
  const mostMs = Math.max(durationMs, 1);
  const shownMs = shownPositionMsOf(positionMs, durationMs);
  const { shownPlace, stepped, notePointer, setPointed } = useShownPlace(inputRef, shownMs, props);
  useSteppedElsewhere(inputRef, stepped.note);
  useTouchSeeks(inputRef, mostMs, (seekMs) => {
    stepped.note();
    onSeek(seekMs);
  });
  return (
    <div className={props.hasTimes === false ? "timeline timeline--alone" : "timeline"}>
      <div className="timeline__track" style={thumbPlace(Math.min(shownMs, mostMs), mostMs)}>
        <input
          ref={inputRef}
          type="range"
          className={rangeClassOf(props.hasKnob)}
          aria-label={label}
          aria-valuetext={clockText(shownMs, language)}
          min={0}
          max={mostMs}
          step={dragStepMs}
          value={Math.min(shownMs, mostMs)}
          disabled={isDisabled}
          data-focus-arrows-are-commands={hasArrowsAsCommands === true ? "" : undefined}
          onChange={(event) => {
            stepped.note();
            onSeek(Number(event.currentTarget.value));
          }}
          onKeyDown={notingArrows(stepped.note)}
          onPointerMove={notePointer}
          onPointerLeave={() => {
            setPointed(undefined);
          }}
        />
        {shownPlace === undefined ? null : (
          <TimeUnderPointer place={shownPlace} durationMs={durationMs} pictures={props.pictures} />
        )}
      </div>
      {props.hasTimes === false ? null : (
        <ClockTimes positionMs={shownMs} durationMs={durationMs} />
      )}
    </div>
  );
}

/**
 * The time at a place on a timeline, above it there (the UI review's "the scrub bar's time", item 10
 * of the UI revamp's first wave, navigation-and-widgets-answers-2026-10-27.md): a mouse's pointer's,
 * or the marker's as a finger drags or arrows step it. Where the film's picture of the place is made
 * (pictures), the picture above the time, the two kept inside the slider's ends (pictureCentrePx);
 * else the time alone, centred on the place. A screen reader hears the slider's own value instead.
 */
function TimeUnderPointer(props: {
  readonly place: Place;
  readonly durationMs: number;
  readonly pictures: ScrubPictures | undefined;
}): JSX.Element {
  const { language } = useTranslation().i18n;
  const { place, durationMs, pictures } = props;
  const placeMs = place.fraction * durationMs;
  const cell = pictures === undefined ? undefined : scrubCellAt(pictures, placeMs);
  const time = clockText(placeMs, language);
  if (pictures === undefined || cell === undefined) {
    return (
      <span
        className="timeline__pointed"
        style={{ insetInlineStart: `${String(place.fraction * 100)}%` }}
        aria-hidden="true"
      >
        {time}
      </span>
    );
  }
  const widthPx = shownPictureWidthPx(pictures, place.windowWidthPx);
  const centrePx = pictureCentrePx(place, widthPx);
  return (
    <span
      className="timeline__pointed timeline__pointed--pictured"
      style={{ insetInlineStart: `${String(centrePx)}px` }}
      aria-hidden="true"
    >
      <ScrubPicture pictures={pictures} cell={cell} widthPx={widthPx} />
      <span className="timeline__picture-time">{time}</span>
    </span>
  );
}

/**
 * Where a picture pictureWidthPx wide is centred over place: at it, but never so near an end of the
 * slider that the picture passes it, so it stays on the stage at the film's start and end; at the
 * slider's middle where the slider is narrower than the picture.
 */
function pictureCentrePx(place: Place, pictureWidthPx: number): number {
  const half = pictureWidthPx / 2;
  if (place.widthPx <= pictureWidthPx) {
    return place.widthPx / 2;
  }
  return Math.min(Math.max(place.fraction * place.widthPx, half), place.widthPx - half);
}

/** Where a film stands as its times show it: never past its end, once its length is known. */
export function shownPositionMsOf(positionMs: number, durationMs: number): number {
  return durationMs > 0 ? Math.min(positionMs, durationMs) : positionMs;
}

/**
 * A slider's key handler noting a step at Left and Right: a television's arrows are the player's
 * seeks (player-commands.ts), heard here too.
 */
function notingArrows(note: () => void): (event: KeyboardEvent<HTMLInputElement>) => void {
  return (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      note();
    }
  };
}

/** The slider's class: knobless where its viewer may not seek (Timeline's hasKnob). */
function rangeClassOf(hasKnob: boolean | undefined): string {
  return hasKnob === false ? "timeline__range timeline__range--knobless" : "timeline__range";
}
