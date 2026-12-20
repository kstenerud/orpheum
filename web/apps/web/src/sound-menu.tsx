// SPDX-License-Identifier: MPL-2.0

import "./sound-menu.css";
import "./play-words.ts";

import type { TFunction } from "i18next";
import { use, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { FileSoundOffsetEntries } from "./file-sound-offset.tsx";
import { IsAdminContext } from "./is-admin.ts";
import { ListEntry, ListNote, ListOption, ListSubmenu } from "./list-box.tsx";
import { StatusNote } from "./status-note.tsx";
import { BoostBox } from "./sound.tsx";
import type { FileOffsetOf } from "./sound-delay.tsx";
import { soundRanges, type SoundRange, type SoundRangeState } from "./own-sound-keeping.ts";
import type { PlayerTracks } from "./player-tracks-context.ts";

/** What ⚙ › Sound's file timing starts from, where the page plays a film of its own (D537). */
export interface SoundMenuTiming {
  /** The device's offset the playback started with, which plays with the file's. */
  readonly deviceInitialMs: number;
  /** The file playing and its offset as the playback started; undefined where not given. */
  readonly file: FileOffsetOf | undefined;
}

/**
 * ⚙ › Sound (R61, D754 §2): a row of ⚙ showing its value, which opens its own list: Dialogue boost,
 * where the sound offers it; Dynamic range, the device's ranges (D336 §5, D598); and, under Sound
 * timing, This file, every person's for the file, an admin's alone to set (D754 §3,
 * file-sound-offset.tsx). Levelling is always on, no switch (D754 §2), and the device's own timing
 * is This device's Audio delay (R62), not the player's. Not drawn where it would hold nothing (the
 * owner, 2026-11-26: "visible only when it makes sense").
 */
export function SoundSettings(props: {
  readonly tracks: PlayerTracks;
  readonly timing: SoundMenuTiming | undefined;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
}): JSX.Element | null {
  const { tracks, videoRef } = props;
  const { boost, soundRange } = tracks;
  const fileTiming = adminsFileTiming(use(IsAdminContext), props.timing);
  if (boost === undefined && soundRange === undefined && fileTiming === undefined) {
    return null;
  }
  return (
    <SoundSubmenu isBoostOn={boost?.isOn} range={soundRange?.current}>
      {boost === undefined ? null : (
        <ListEntry>
          <BoostBox state={boost} />
        </ListEntry>
      )}
      {soundRange === undefined ? null : <SoundRangeEntries state={soundRange} />}
      {fileTiming === undefined ? null : (
        <>
          <SoundTimingHeading />
          <FileSoundOffsetEntries
            videoRef={videoRef}
            file={fileTiming.file}
            deviceInitialMs={fileTiming.deviceInitialMs}
          />
        </>
      )}
    </SoundSubmenu>
  );
}

/** The file's timing where ⚙ › Sound shows it: to an admin alone, where the page gives one (D754 §3). */
function adminsFileTiming(
  isAdmin: boolean,
  timing: SoundMenuTiming | undefined,
): { readonly deviceInitialMs: number; readonly file: FileOffsetOf } | undefined {
  const file = timing?.file;
  return isAdmin && timing !== undefined && file !== undefined
    ? { deviceInitialMs: timing.deviceInitialMs, file }
    : undefined;
}

/**
 * ⚙'s Sound row (R61), the player's and a cast's remote's alike: "Sound", its value the range
 * playing and whether the boost is on, opening onto its entries (children).
 */
export function SoundSubmenu(props: {
  readonly isBoostOn: boolean | undefined;
  readonly range: SoundRange | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <ListSubmenu name={t("play.audio.label")} value={soundValueText(t, props)}>
      {props.children}
    </ListSubmenu>
  );
}

/**
 * What ⚙'s Sound row says of it: the range playing, then the boost where it is on; with neither,
 * that the boost is off where it is offered, else its timing, all it then holds.
 */
export function soundValueText(
  t: TFunction,
  sound: { readonly isBoostOn: boolean | undefined; readonly range: SoundRange | undefined },
): string {
  const parts = [
    sound.range === undefined ? undefined : t(`play.soundRange.${sound.range}`),
    sound.isBoostOn === true ? t("play.boost") : undefined,
  ].filter((part) => part !== undefined);
  if (parts.length > 0) {
    return parts.join(" · ");
  }
  return sound.isBoostOn === false ? t("play.boostOff") : t("play.soundOffset.timing");
}

/**
 * ⚙ › Sound's Dynamic range (D336 §2, §5): its heading over the ranges, the device's own marked,
 * and what failed in keeping the last one chosen; a cast's remote's too, over its receiver's range
 * (D598 §3). Its ranges are choices of Sound's own list, a menu having one level of submenus (D538).
 */
export function SoundRangeEntries(props: { readonly state: SoundRangeState }): JSX.Element {
  const { t } = useTranslation();
  const { current, choose, problem } = props.state;
  return (
    <>
      <SoundHeading text={t("play.soundRange.menu")} />
      {soundRanges.map((soundRange) => (
        <ListOption
          key={soundRange}
          isCurrent={soundRange === current}
          onChoose={() => {
            choose(soundRange);
          }}
        >
          {t(`play.soundRange.${soundRange}`)}
        </ListOption>
      ))}
      {problem === undefined ? null : (
        <ListNote>
          <StatusNote told={{ kind: "problem", text: problem }} />
        </ListNote>
      )}
    </>
  );
}

/** ⚙ › Sound's Sound timing heading, over the timings that follow it. */
export function SoundTimingHeading(): JSX.Element {
  const { t } = useTranslation();
  return <SoundHeading text={t("play.soundOffset.timing")} />;
}

/** A heading of ⚙ › Sound's list, over the rows that follow it: a muted label, not a choice. */
function SoundHeading(props: { readonly text: string }): JSX.Element {
  return (
    <ListNote>
      <span className="sound-menu__heading">{props.text}</span>
    </ListNote>
  );
}
