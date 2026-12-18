// SPDX-License-Identifier: MPL-2.0

import "./player-controls.css";
import "./play-words.ts";

import type { JSX, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { FullScreenButton } from "./full-screen-button.tsx";
import { IconButton } from "./icon-button.tsx";
import {
  MutedIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  SeekBackIcon,
  SeekForwardIcon,
  SoundIcon,
} from "./player-icons.tsx";
import type { PlayerSound, PlayerSource } from "./playback-target.ts";
import { seekStepMs } from "./seek-ahead.ts";
import { TargetTimeline } from "./target-timeline.tsx";
import { useSessionHere } from "./together-membership.ts";
import { shownName } from "./together-state.ts";
import { VolumeRange } from "./volume-range.tsx";
import { useSideTapsOf } from "./side-taps.ts";

/**
 * The controls a bar offers: play or pause; a step back and forward (seekStepMs); the previous and
 * the next in the sequence, where the bar is given them (SequenceMoves); the timeline; the sound
 * (mute, and the volume where the page can set it); full screen.
 */
export type PlayerControl =
  "play" | "steps" | "previous" | "next" | "timeline" | "sound" | "fullScreen";

/**
 * What the bar's previous and next play (D407 §1–§2): the video before and after this one in its
 * sequence, each absent where there is none to go to, and its button with it.
 */
export interface SequenceMoves {
  readonly previous?: (() => void) | undefined;
  readonly next?: (() => void) | undefined;
}

/**
 * The player's bar (D369 §1), one for every device and every source: over a film on this page, a
 * television's or a computer's (their overlays decide when it shows), or a page of its own that
 * commands a film elsewhere (a cast's remote). It draws the controls it is given, in one order: the
 * buttons, whatever aside the page adds, full screen, then the sound, its volume last in the row, as a
 * slider keeps Left and Right for itself and an arrow could not pass it to what came after; then the
 * timeline. The full-screen overlay's row (isOverlayRow, D407 §1) puts play between the steps, in a
 * leading group, and its menus, full screen and the sound in a trailing one, the aside between.
 */
export function PlayerControls(props: {
  readonly source: PlayerSource;
  readonly controls: readonly PlayerControl[];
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
  /** The overlay row's menus' openers, 💬 🎧 ⁝ (player-menus.tsx), the film's group. */
  readonly menus?: ReactNode | undefined;
  /**
   * The overlay row's where and with whom, Watch together and Play on, after a line that parts them
   * from the film's group, full screen last (D740's two groups).
   */
  readonly places?: ReactNode | undefined;
  /** The film's video, whose stage full screen puts full screen; none, the stage the bar is in. */
  readonly videoRef?: RefObject<HTMLVideoElement | null> | undefined;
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
        videoRef={props.videoRef}
      />
      {controls.includes("timeline") ? (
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
  readonly controls: readonly PlayerControl[];
  readonly isOverVideo: boolean | undefined;
  readonly playRef: RefObject<HTMLDivElement | null> | undefined;
  readonly aside: ReactNode;
  readonly isOverlayRow: boolean | undefined;
  readonly isPlayLarger: boolean | undefined;
  readonly moves: SequenceMoves | undefined;
  readonly menus: ReactNode;
  readonly places: ReactNode;
  readonly videoRef: RefObject<HTMLVideoElement | null> | undefined;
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
      <SequenceMoveButton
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

/**
 * The bar's buttons among the controls given (PlayerControls): in the bar's order, or as the
 * overlay's row, previous, the steps with play between them and next in a leading group (a move
 * there is none of keeping its place), and trailing the film's menus, a line, then where and with
 * whom it plays (places) and full screen (D740's two groups).
 */
function ControlButtons(props: ButtonsParts): JSX.Element {
  const { source, controls, isOverVideo, aside, isOverlayRow, moves } = props;
  const has = (control: PlayerControl): boolean => controls.includes(control);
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
  const play = has("play") ? <PlayButton {...props} /> : null;
  const step = (isForward: boolean): JSX.Element | null =>
    has("steps") ? (
      <StepButton source={source} isOverVideo={isOverVideo} isForward={isForward} />
    ) : null;
  const ending = (
    <>
      {has("fullScreen") ? <FullScreenButton inStageRef={props.videoRef} /> : null}
      {has("sound") && source.sound !== undefined ? (
        <SoundControls sound={source.sound} isOverVideo={isOverVideo} />
      ) : null}
    </>
  );
  const asideSpan = <span className="player-controls__aside">{aside}</span>;
  return isOverlayRow === true ? (
    <div className="player-controls__buttons">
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
 * The overlay row's trailing groups (D740's two groups, board 22): the film's menus, a line, then
 * where and with whom it plays (places) and what ends the row (children), full screen.
 */
function TrailingGroups(
  props: Pick<ButtonsParts, "menus" | "places" | "controls"> & { readonly children: ReactNode },
): JSX.Element {
  const hasLine = props.places !== undefined || props.controls.includes("fullScreen");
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
 * The overlay's play and pause, in px: the round size a step above the phone's centre buttons (56 px,
 * player-overlay.css), larger than every other button (D555 §8). A justified constant, a size.
 */
const largerPlayPx = 64;

/**
 * A control's label where its source takes it (isAllowed), or, greyed for a Watch Together guest whose
 * link does not give it, the label saying whose it is: "(Ann only)", the host's shown name (D740's
 * slice 8; plans/playback-2026-12-17.md, Guests).
 */
function useLabelOfMay(): (control: string, isAllowed: boolean | undefined) => string {
  const { t } = useTranslation();
  const session = useSessionHere();
  return (control, isAllowed) => {
    if (isAllowed !== false) {
      return control;
    }
    const host = session?.host;
    return host === undefined
      ? t("playerControls.onlyTheHosts", { control })
      : t("playerControls.onlyTheirs", {
          control,
          name: shownName(t, host, session?.people ?? []),
        });
  };
}

/** Play or pause, larger than the other buttons where isPlayLarger, the overlay's (D555 §8). */
function PlayButton({
  source,
  isOverVideo,
  playRef,
  isPlayLarger,
}: Pick<ButtonsParts, "source" | "isOverVideo" | "playRef" | "isPlayLarger">): JSX.Element {
  const { t } = useTranslation();
  const labelOf = useLabelOfMay();
  return (
    <IconButton
      ref={playRef}
      isOverVideo={isOverVideo}
      label={labelOf(
        source.isPaused ? t("playerControls.play") : t("playerControls.pause"),
        source.canPlayPause,
      )}
      icon={source.isPaused ? <PlayIcon /> : <PauseIcon />}
      isDisabled={!source.isReady}
      isUnavailable={source.canPlayPause === false}
      size={isPlayLarger === true ? largerPlayPx : undefined}
      onClick={source.playOrPause}
    />
  );
}

/**
 * A step back or forward, seekStepMs from where the film shows, never before the start nor past the
 * end: presses in a row add up, as the source shows each one's place at once.
 */
function StepButton(props: {
  readonly source: PlayerSource;
  readonly isOverVideo: boolean | undefined;
  readonly isForward: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { source, isForward } = props;
  const labelOf = useLabelOfMay();
  const byMs = isForward ? seekStepMs : -seekStepMs;
  return (
    <IconButton
      isOverVideo={props.isOverVideo}
      label={labelOf(
        isForward ? t("playerControls.forward") : t("playerControls.back"),
        source.canSeek,
      )}
      icon={isForward ? <SeekForwardIcon /> : <SeekBackIcon />}
      isDisabled={!source.isReady}
      isUnavailable={source.canSeek === false}
      onClick={() => {
        seekStepped(source, byMs);
      }}
    />
  );
}

/**
 * Seeks source byMs from where it stands, kept within the film: the bar's ⟲ and ⟳, over the video
 * and over the castee (play-castee.tsx).
 */
export function seekStepped(source: PlayerSource, byMs: number): void {
  const mostMs = source.durationMs > 0 ? source.durationMs : Number.POSITIVE_INFINITY;
  source.seekTo(Math.min(Math.max(0, source.atMs + byMs), mostMs));
}

/**
 * Previous or next in the sequence, which plays that video (SequenceMoves): the bar's (D471).
 */
function SequenceMoveButton(props: {
  readonly isOverVideo: boolean | undefined;
  readonly isForward: boolean;
  /** Whether it takes no press now, its source not ready (PlayerSource's isReady). */
  readonly isDisabled: boolean;
  readonly onMove: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { buttonRef, onClick } = useSideTapsOf(props.isForward, props.onMove);
  return (
    <IconButton
      ref={buttonRef}
      isOverVideo={props.isOverVideo}
      isDisabled={props.isDisabled}
      label={props.isForward ? t("playerControls.next") : t("playerControls.previous")}
      icon={props.isForward ? <NextIcon /> : <PreviousIcon />}
      onClick={onClick}
    />
  );
}

/**
 * The class of the box round SoundControls' mute, the speaker that 🔈's pop-up lays over its button
 * (player-menus.tsx): a name to find it by; the box is the button's own (player-controls.css).
 */
export const muteClass = "player-controls__mute";

/**
 * Mute, and the volume where the page can set it: beside it in the bar, or upright in the overlay's
 * 🔈 pop-up (isUpright; player-menus.tsx, D407 §10, Q11).
 */
export function SoundControls(props: {
  readonly sound: PlayerSound;
  readonly isOverVideo: boolean | undefined;
  readonly isUpright?: boolean | undefined;
  /** Whether focus can come to the slider (VolumeRange's isFocusable). */
  readonly isRangeFocusable?: boolean | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { sound, isOverVideo } = props;
  const isSilent = sound.isMuted || sound.volume === 0;
  return (
    <span
      className={
        props.isUpright === true
          ? "player-controls__sound player-controls__sound--upright"
          : "player-controls__sound"
      }
    >
      <span className={muteClass}>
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
          isUpright={props.isUpright}
          isFocusable={props.isRangeFocusable}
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
