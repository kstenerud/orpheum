// SPDX-License-Identifier: MPL-2.0

/*
 * The remote's layout's pieces (D548 §1, §4–§6), drawn by the castee's Play page and by the Play
 * page under the film held upright (the owner, 2026-11-26: "the one with the remote-control looking
 * layout (3x3 pad). That should be the layout for portrait and landscape mode when casting, and the
 * layout in portrait for local playback"): the timeline with the time under it at its end
 * (PadTimeline), the 3×3 pad (RemotePad), and the menus' row (PadMenus). Each page lays them out
 * (play-castee.css, page-controls.css); the keys are the page's own (useStageCommands,
 * usePlayersControls), not the pad's.
 */

import type { SequenceMoves } from "./player-control.ts";
import "./remote-pad.css";
import "./play-words.ts";
import "./cast-words.ts";

import type { JSX, MouseEvent, PointerEvent, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { FullScreenButton } from "./full-screen-button.tsx";
import { IconButton, type IconButtonSize } from "./icon-button.tsx";
import { useHeldRepeats } from "./held-repeats.ts";
import type { PlayerSound, PlayerSource } from "./playback-target.ts";
import { seekStepped } from "./player-controls.tsx";
import {
  MutedIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  SeekBackIcon,
  SeekForwardIcon,
  VolumeDownIcon,
  VolumeUpIcon,
} from "./player-icons.tsx";
import type { Control } from "./control-set.ts";
import { seekStepMs } from "./seek-ahead.ts";
import { isSeekable, TargetTimeline } from "./target-timeline.tsx";
import { stepSound } from "./volume-step.ts";

/** What the pad's volume does: a step down or up, and Mute; each shows the volume's Pill. */
export interface RemoteSoundMoves {
  readonly isMuted: boolean;
  readonly step: (direction: -1 | 1) => void;
  readonly toggleMute: () => void;
}

/**
 * The pad's volume over a film's level, sound (D548 §6): a step down or up (stepSound, D562);
 * Mute turning it off or on. Each tells onShown, which shows the volume's Pill. Undefined where the
 * target says no level.
 */
export function remoteSoundMovesOf(
  sound: PlayerSound | undefined,
  onShown: () => void,
): RemoteSoundMoves | undefined {
  if (sound === undefined) {
    return undefined;
  }
  return {
    isMuted: sound.isMuted,
    step: (direction) => {
      stepSound(sound, direction);
      onShown();
    },
    toggleMute: () => {
      sound.setMuted(!sound.isMuted);
      onShown();
    },
  };
}

/** The volume's moves while the target is yet to say its level (RemotePad's "awaited"): none. */
const noSound: RemoteSoundMoves = {
  isMuted: false,
  step: () => undefined,
  toggleMute: () => undefined,
};

/**
 * The timeline the whole width, the time close under it at its end (D548 §4; the owner, 2026-11-26), its slider's arrows the
 * player's seeks where hasArrowsAsCommands; disabled as isDisabled says, else while the target takes
 * no seek (TargetTimeline).
 */
export function PadTimeline(props: {
  readonly source: PlayerSource;
  readonly isDisabled?: boolean | undefined;
  readonly hasArrowsAsCommands: boolean;
}): JSX.Element {
  return (
    <div className="remote-pad__timeline" data-focus-container="">
      <TargetTimeline
        target={props.source}
        isDisabled={props.isDisabled}
        hasArrowsAsCommands={props.hasArrowsAsCommands}
        timesClassName="remote-pad__time"
      />
    </div>
  );
}

/**
 * The pad (D548 §5): three equal columns, each button centred in its cell. Previous, an empty cell,
 * Next; Back 10 s, Play or Pause, Forward 10 s; Volume down, Mute, Volume up. A button shows only
 * where pressing it can do something (the owner, 2026-11-26), its cell left empty and out of the
 * focus order, nothing else moving: Previous where something plays before, Next where something
 * plays next (moves), each as the page shows them (shown, the control set's pad, R43: a guest's
 * rights, R24); the volume's row is gone where the page sets no level (sound), and waits, drawn, while a castee is
 * yet to say whether it has one: a castee's is its film's level
 * there, a phone playing itself has none (D555 §10). While the target is not reached (isDisabled)
 * every button is aria-disabled, a press doing nothing (§9). Play is playRef, which the page focuses
 * as full screen ends. With no button to show and no volume's row, no pad is drawn at all.
 */
export function RemotePad(props: {
  readonly source: PlayerSource;
  readonly moves: SequenceMoves | undefined;
  readonly shown: readonly Control[];
  /**
   * The volume's moves; "awaited" where the target is yet to say whether it has a level, its row
   * drawn waiting, so the pad is its whole size from the first (the owner, 2026-11-28: a cast's page
   * "seems to rearrange the page layout a few times before settling").
   */
  readonly sound: RemoteSoundMoves | "awaited" | undefined;
  readonly isDisabled: boolean;
  /** Whether the volume's row takes no press, as isDisabled where unsaid; a cast's start leaves it usable (D569 §2). */
  readonly isSoundDisabled?: boolean | undefined;
  readonly playRef?: RefObject<HTMLDivElement | null> | undefined;
}): JSX.Element | null {
  const { source, moves, shown, sound, isDisabled } = props;
  const { previous, next } = shownMovesOf(moves, shown);
  const canSeek = shown.includes("seekBack") && isSeekable(source);
  const canPlay = shown.includes("play");
  // Nothing to press, none drawn: a guest whose link gives no play nor pause had an empty box under
  // the film (the owner, 2026-12-21).
  const hasAButton = previous !== undefined || next !== undefined || canSeek || canPlay;
  if (!hasAButton && sound === undefined) {
    return null;
  }
  return (
    <div className="remote-pad" data-focus-container="">
      <MovesRow previous={previous} next={next} isDisabled={isDisabled} />
      <PlayRow
        source={source}
        canSeek={canSeek}
        canPlay={canPlay}
        isDisabled={isDisabled}
        playRef={props.playRef}
      />
      <PadSound sound={sound} isDisabled={props.isSoundDisabled ?? isDisabled} />
    </div>
  );
}

/** Previous and Next as the page shows them: each undefined where it cannot move or is not shown. */
function shownMovesOf(
  moves: SequenceMoves | undefined,
  shown: readonly Control[],
): Pick<SequenceMoves, "previous" | "next"> {
  return {
    previous: shown.includes("previous") ? moves?.previous : undefined,
    next: shown.includes("next") ? moves?.next : undefined,
  };
}

/** The pad's volume row, drawn waiting while sound is "awaited"; none where the page sets no level. */
function PadSound(props: {
  readonly sound: RemoteSoundMoves | "awaited" | undefined;
  readonly isDisabled: boolean;
}): JSX.Element | null {
  const { sound } = props;
  if (sound === undefined) {
    return null;
  }
  return (
    <VolumeRow
      sound={sound === "awaited" ? noSound : sound}
      isDisabled={sound === "awaited" || props.isDisabled}
    />
  );
}

/** The pad's first row: Previous, an empty cell, Next, each cell empty where it cannot move. */
function MovesRow(props: {
  readonly previous: (() => void) | undefined;
  readonly next: (() => void) | undefined;
  readonly isDisabled: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { previous, next, isDisabled } = props;
  return (
    <>
      <PadCell>
        {previous === undefined ? null : (
          <PadButton
            size="pad"
            label={t("playerControls.previous")}
            icon={<PreviousIcon />}
            isDisabled={isDisabled}
            onPress={previous}
          />
        )}
      </PadCell>
      <PadCell>{null}</PadCell>
      <PadCell>
        {next === undefined ? null : (
          <PadButton
            size="pad"
            label={t("playerControls.next")}
            icon={<NextIcon />}
            isDisabled={isDisabled}
            onPress={next}
          />
        )}
      </PadCell>
    </>
  );
}

/** The pad's second row: Back 10 s, Play or Pause, Forward 10 s, each cell empty where not shown. */
function PlayRow(props: {
  readonly source: PlayerSource;
  readonly canSeek: boolean;
  readonly canPlay: boolean;
  readonly isDisabled: boolean;
  readonly playRef: RefObject<HTMLDivElement | null> | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { source, canSeek, isDisabled } = props;
  const step = (isForward: boolean): JSX.Element | null =>
    canSeek ? (
      <PadButton
        size="pad"
        label={isForward ? t("playerControls.forward") : t("playerControls.back")}
        icon={isForward ? <SeekForwardIcon /> : <SeekBackIcon />}
        isDisabled={isDisabled}
        onPress={() => {
          seekStepped(source, isForward ? seekStepMs : -seekStepMs);
        }}
      />
    ) : null;
  return (
    <>
      <PadCell>{step(false)}</PadCell>
      <PadCell>
        {props.canPlay ? (
          <PadButton
            buttonRef={props.playRef}
            size="padPlay"
            label={source.isPaused ? t("playerControls.play") : t("playerControls.pause")}
            icon={source.isPaused ? <PlayIcon /> : <PauseIcon />}
            isDisabled={isDisabled}
            onPress={source.playOrPause}
          />
        ) : null}
      </PadCell>
      <PadCell>{step(true)}</PadCell>
    </>
  );
}

/** The pad's third row: Volume down, held repeating; Mute, a toggle; Volume up, held repeating. */
function VolumeRow(props: {
  readonly sound: RemoteSoundMoves;
  readonly isDisabled: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { sound, isDisabled } = props;
  const down = useHeldRepeats(() => {
    sound.step(-1);
  });
  const up = useHeldRepeats(() => {
    sound.step(1);
  });
  return (
    <>
      <PadCell>
        <PadButton
          size="pad"
          label={t("cast.pad.volumeDown")}
          icon={<VolumeDownIcon />}
          isDisabled={isDisabled}
          {...down}
        />
      </PadCell>
      <PadCell>
        <PadButton
          size="pad"
          label={t("playerControls.mute")}
          icon={<MutedIcon />}
          isDisabled={isDisabled}
          isPressed={sound.isMuted}
          onPress={sound.toggleMute}
        />
      </PadCell>
      <PadCell>
        <PadButton
          size="pad"
          label={t("cast.pad.volumeUp")}
          icon={<VolumeUpIcon />}
          isDisabled={isDisabled}
          {...up}
        />
      </PadCell>
    </>
  );
}

/** One of the pad's nine cells, its button centred in it; empty where it has none. */
function PadCell(props: { readonly children: ReactNode }): JSX.Element {
  return <div className="remote-pad__cell">{props.children}</div>;
}

/** A pad's button, its icon bare on the page's ground (the UI revamp's components.md). */
function PadButton(props: {
  readonly size: IconButtonSize;
  readonly label: string;
  readonly icon: ReactNode;
  readonly isDisabled: boolean;
  readonly isPressed?: boolean;
  readonly buttonRef?: RefObject<HTMLDivElement | null> | undefined;
  readonly onPress: (event: MouseEvent<HTMLDivElement>) => void;
  readonly onPointerDown?: (event: PointerEvent<HTMLDivElement>) => void;
}): JSX.Element {
  const { buttonRef, size, label, icon, isPressed, isDisabled, onPress, onPointerDown } = props;
  return (
    <IconButton
      ref={buttonRef}
      size={size}
      label={label}
      icon={icon}
      isPressed={isPressed}
      isUnavailable={isDisabled}
      onClick={onPress}
      onPointerDown={onPointerDown}
    />
  );
}

/**
 * The buttons' row under the pad, on the pad's three columns (P13, D787 §8): with ⤢ (the player),
 * the menus given from under back 10 s and ⤢ under forward 10 s; a castee's, casting never full
 * screen, has its end of the cast there in ⤢'s place (inFullScreensPlace, D803); with neither, the
 * menus centred, the middle one under pause (remote-pad.css). A menu with nothing in it is not
 * drawn, the rest keeping the alignment. ⤢ puts the stage fullScreenOf holds, or the one it is in,
 * full screen, where the overlay is the controls (D555 §9). No sign of Cast (R44).
 */
export function PadMenus(props: {
  readonly menus: ReactNode;
  readonly fullScreenOf?: RefObject<HTMLElement | null> | undefined;
  readonly inFullScreensPlace?: ReactNode;
}): JSX.Element {
  const end =
    props.fullScreenOf === undefined ? (
      props.inFullScreensPlace
    ) : (
      <FullScreenButton inStageRef={props.fullScreenOf} />
    );
  const hasEnd = end !== undefined && end !== null;
  return (
    <div
      className={`remote-pad__menus ${hasEnd ? "remote-pad__menus--split" : "remote-pad__menus--centred"}`}
      data-focus-container=""
    >
      <div className="remote-pad__chips">{props.menus}</div>
      {hasEnd ? <div className="remote-pad__cell remote-pad__end">{end}</div> : null}
    </div>
  );
}
