// SPDX-License-Identifier: MPL-2.0

import "./player-controls.css";
import "./play-words.ts";

import type { JSX, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { FullScreenButton } from "./full-screen-button.tsx";
import { IconButton } from "./icon-button.tsx";
import type { Control } from "./control-set.ts";
import { MutedIcon, SoundIcon } from "./player-icons.tsx";
import type { PlayerSound, PlayerSource } from "./playback-target.ts";
import type { SequenceMoves } from "./player-control.ts";
import { TargetTimeline } from "./target-timeline.tsx";
import { MoveButton, PlayPauseButton, StepButton } from "./transport-buttons.tsx";
import { VolumeRange } from "./volume-range.tsx";

/**
 * The player's bar (D369 §1), one for every device and every source: over a film on this page, a
 * television's or a computer's (their overlays decide when it shows), or a page of its own that
 * commands a film elsewhere (a cast's remote). It draws the controls it is given, in one order: the
 * buttons, whatever aside the page adds, full screen, then the sound, its volume last in the row, as a
 * slider keeps Left and Right for itself and an arrow could not pass it to what came after; then the
 * timeline. The full-screen overlay's row (isOverlayRow, D407 §1) puts play between the steps, in a
 * leading group, and its menus, full screen and the sound in a trailing one, the aside between.
 * Where there is no full screen, as casting, what the page gives in its place stands there
 * (inFullScreensPlace: the castee page's end of the cast, D803).
 *
 * Its buttons are the control set's (controlSet, control-set.ts), in its words: previous, seekBack,
 * play, seekForward, next and fullScreen; the set's volume and menus are the menus' (menus), not the
 * bar's. Its own mute and volume (hasMuteAndVolume) and its timeline (hasTimeline) are no control of
 * the set: the overlay draws its timeline in a row of its own and its sound in 🔊.
 */
export function PlayerControls(props: {
  readonly source: PlayerSource;
  readonly controls: readonly Control[];
  /** Whether the bar ends with its timeline. */
  readonly hasTimeline?: boolean | undefined;
  /** Whether the bar has the sound's mute, and its volume where the page can set it. */
  readonly hasMuteAndVolume?: boolean | undefined;
  /** Whether the bar is drawn over a film, its buttons on the film's control ground. */
  readonly isOverVideo?: boolean | undefined;
  /** Play or pause's button, which a television's overlay moves focus to as it opens. */
  readonly playRef?: RefObject<HTMLDivElement | null> | undefined;
  /** The timeline's slider, which a television's overlay asks whether it has focus. */
  readonly timelineRef?: RefObject<HTMLInputElement | null> | undefined;
  /** Whether the timeline's Left and Right are the player's commands (a television's). */
  readonly hasArrowsAsCommands?: boolean | undefined;
  /** What the page adds at the buttons' end: a television's "Ends at". */
  readonly aside?: ReactNode | undefined;
  /** Whether the buttons are the full-screen overlay's row, play between the steps. */
  readonly isOverlayRow?: boolean | undefined;
  /** Whether play and pause is larger than the other buttons: the overlay's (D555 §8). */
  readonly isPlayLarger?: boolean | undefined;
  /** What previous and next play, where the controls hold them. */
  readonly moves?: SequenceMoves | undefined;
  /** The overlay row's menus' openers, Talk 🔊 💬 ⚙ (player-menus.tsx), the film's group. */
  readonly menus?: ReactNode | undefined;
  /**
   * The overlay row's where and with whom, Watch together and Play on, after a line that parts them
   * from the film's group, full screen last (D740's two groups).
   */
  readonly places?: ReactNode | undefined;
  /**
   * The overlay row's first, before the transport, which then stands at the row's centre: the way
   * back in full screen where the row has room for it (P6).
   */
  readonly start?: JSX.Element | null | undefined;
  /** The film's video, whose stage full screen puts full screen; none, the stage the bar is in. */
  readonly videoRef?: RefObject<HTMLVideoElement | null> | undefined;
  /** What stands in full screen's place where the controls have none: a castee's end of the cast (D803). */
  readonly inFullScreensPlace?: ReactNode;
}): JSX.Element {
  const { source, controls, isOverVideo, playRef, aside, isOverlayRow, moves, menus } = props;
  return (
    <div className="player-controls">
      <ControlButtons
        source={source}
        controls={controls}
        isOverVideo={isOverVideo}
        playRef={playRef}
        aside={aside}
        isOverlayRow={isOverlayRow}
        isPlayLarger={props.isPlayLarger}
        moves={moves}
        menus={menus}
        places={props.places}
        start={props.start ?? undefined}
        videoRef={props.videoRef}
        inFullScreensPlace={props.inFullScreensPlace}
        hasMuteAndVolume={props.hasMuteAndVolume === true}
      />
      {props.hasTimeline === true ? (
        <TargetTimeline
          target={source}
          inputRef={props.timelineRef}
          hasArrowsAsCommands={props.hasArrowsAsCommands}
        />
      ) : null}
    </div>
  );
}

/** What the bar's buttons are drawn from (ControlButtons): PlayerControls' props but the timeline's. */
interface ButtonsParts {
  readonly source: PlayerSource;
  readonly controls: readonly Control[];
  readonly hasMuteAndVolume: boolean;
  readonly isOverVideo: boolean | undefined;
  readonly playRef: RefObject<HTMLDivElement | null> | undefined;
  readonly aside: ReactNode;
  readonly isOverlayRow: boolean | undefined;
  readonly isPlayLarger: boolean | undefined;
  readonly moves: SequenceMoves | undefined;
  readonly menus: ReactNode;
  readonly places: ReactNode;
  readonly start?: JSX.Element | undefined;
  readonly videoRef: RefObject<HTMLVideoElement | null> | undefined;
  readonly inFullScreensPlace: ReactNode;
}

/**
 * A move to the previous or next title (go), waiting while its source is not ready; where there is
 * none, the overlay's row keeps its place, so the others stand where they stand with both: "The
 * center buttons should always behave in placement as if all 5 were always available" (the owner,
 * 2026-11-23).
 */
function MoveOrPlace(props: {
  readonly go: (() => void) | undefined;
  readonly source: PlayerSource;
  readonly isOverVideo: boolean;
  readonly isForward: boolean;
  readonly isOverlayRow: boolean;
}): JSX.Element | null {
  if (props.go !== undefined) {
    return (
      <MoveButton
        isOverVideo={props.isOverVideo}
        isForward={props.isForward}
        isDisabled={!props.source.isReady}
        onMove={props.go}
      />
    );
  }
  return props.isOverlayRow ? (
    <span className="player-controls__move-place" aria-hidden="true" />
  ) : null;
}

/** The overlay row's class: marked as started where the way back stands first in it (P6). */
function rowClassOf(start: ButtonsParts["start"]): string {
  return start === undefined
    ? "player-controls__buttons"
    : "player-controls__buttons player-controls__buttons--started";
}

/**
 * The bar's buttons among the controls given (PlayerControls): in the bar's order, or as the
 * overlay's row, previous, the steps with play between them and next in a leading group (a move
 * there is none of keeping its place), and trailing the film's menus, a line, then where and with
 * whom it plays (places) and full screen (D740's two groups).
 */
function ControlButtons(props: ButtonsParts): JSX.Element {
  const { source, controls, isOverVideo, aside, isOverlayRow, moves } = props;
  const has = (control: Control): boolean => controls.includes(control);
  const move = (isForward: boolean): JSX.Element | null => {
    const go = isForward ? moves?.next : moves?.previous;
    return (
      <MoveOrPlace
        go={has(isForward ? "next" : "previous") ? go : undefined}
        source={source}
        isOverVideo={isOverVideo === true}
        isForward={isForward}
        isOverlayRow={isOverlayRow === true}
      />
    );
  };
  // The bar's transport waits, out of the focus order, while its source is not ready.
  const look = { source, isOverVideo, isDisabled: !source.isReady };
  const play = has("play") ? (
    <PlayPauseButton
      {...look}
      buttonRef={props.playRef}
      size={props.isPlayLarger === true ? "largerPlay" : undefined}
    />
  ) : null;
  const step = (isForward: boolean): JSX.Element | null =>
    has(isForward ? "seekForward" : "seekBack") ? (
      <StepButton {...look} isForward={isForward} />
    ) : null;
  const ending = <RowEnd {...props} />;
  const asideSpan = <span className="player-controls__aside">{aside}</span>;
  const { start } = props;
  return isOverlayRow === true ? (
    <div className={rowClassOf(start)}>
      {start === undefined ? null : <span className="player-controls__start">{start}</span>}
      <span className="player-controls__leading">
        {move(false)}
        <span className="player-controls__centre">
          {step(false)}
          {play}
          {step(true)}
        </span>
        {move(true)}
      </span>
      {asideSpan}
      <TrailingGroups {...props}>{ending}</TrailingGroups>
    </div>
  ) : (
    <div className="player-controls__buttons">
      {move(false)}
      {play}
      {step(false)}
      {step(true)}
      {move(true)}
      {asideSpan}
      {ending}
    </div>
  );
}

/**
 * What ends the bar's buttons: full screen, or what the page gives in its place where there is none
 * (inFullScreensPlace, D803), then the sound.
 */
function RowEnd(
  props: Pick<
    ButtonsParts,
    "source" | "controls" | "hasMuteAndVolume" | "isOverVideo" | "videoRef" | "inFullScreensPlace"
  >,
): JSX.Element {
  const { source, controls } = props;
  return (
    <>
      {controls.includes("fullScreen") ? (
        <FullScreenButton inStageRef={props.videoRef} />
      ) : (
        props.inFullScreensPlace
      )}
      {props.hasMuteAndVolume && source.sound !== undefined ? (
        <SoundControls sound={source.sound} isOverVideo={props.isOverVideo} />
      ) : null}
    </>
  );
}

/**
 * The overlay row's trailing groups (D740's two groups, board 22): the film's menus, a line, then
 * where and with whom it plays (places) and what ends the row (children), full screen.
 */
function TrailingGroups(
  props: Pick<ButtonsParts, "menus" | "places" | "controls" | "inFullScreensPlace"> & {
    readonly children: ReactNode;
  },
): JSX.Element {
  const hasLine =
    props.places !== undefined ||
    props.controls.includes("fullScreen") ||
    props.inFullScreensPlace !== undefined;
  return (
    <span className="player-controls__trailing">
      {props.menus}
      {hasLine ? <span className="player-controls__divider" aria-hidden="true" /> : null}
      {props.places}
      {props.children}
    </span>
  );
}

/**
 * Mute, and the volume beside it where the page can set it: in the bar, and across the top of the
 * overlay's 🔊 (volume-row.tsx, D774 §8).
 */
export function SoundControls(props: {
  readonly sound: PlayerSound;
  readonly isOverVideo: boolean | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { sound, isOverVideo } = props;
  const isSilent = sound.isMuted || sound.volume === 0;
  return (
    <span className="player-controls__sound">
      <span className="player-controls__mute">
        <IconButton
          isOverVideo={isOverVideo}
          label={isSilent ? t("playerControls.unmute") : t("playerControls.mute")}
          icon={isSilent ? <MutedIcon /> : <SoundIcon />}
          onClick={() => {
            if (sound.isMuted || sound.volume > 0) {
              sound.setMuted(!sound.isMuted);
            } else {
              sound.setVolume(1); // turned all the way down: sound on is the volume back up
            }
          }}
        />
      </span>
      {sound.canSetVolume ? (
        <VolumeRange
          label={t("playerControls.volume")}
          value={sound.isMuted ? 0 : sound.volume}
          most={1}
          onChange={(volume) => {
            sound.setVolume(volume);
            if (volume > 0 && sound.isMuted) {
              sound.setMuted(false);
            }
          }}
        />
      ) : null}
    </span>
  );
}
