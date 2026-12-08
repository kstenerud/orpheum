// SPDX-License-Identifier: MPL-2.0

/**
 * The Play page's sound controls as one panel a cast's remote reads and works (playback-sound.ts in
 * the SDK): the dialogue boost's switch, levelling's, the audio track's menu and the sound's timing
 * (the owner, 2026-11-06: "Put a control in ... cast"), the file's own timing (D537) and the film's level and mute on a cast's
 * receiver (D440 §2) and the device's dynamic range (D598 §3) each say here how they stand, which the receiver tells its session for the remote to show, and each carries out the
 * remote's choice of it as its own press, kept for the person as a press is. A Fire TV's own controls
 * are hidden while it is controlled, so its sound could only be changed after taking control back
 * (the owner, VQ116's run).
 */

import type { PlaybackSound, PlayerSoundRange, SoundChoice, SoundTrack } from "@orpheum/sdk";
import { createContext, use, useEffect, type Context } from "react";
import { useLatest } from "./latest.ts";

/** One control's part of the sound, as it stands. */
type SoundPart =
  | { readonly kind: "boost"; readonly isOn: boolean }
  | { readonly kind: "levelling"; readonly isOn: boolean }
  | {
      readonly kind: "audioTrack";
      readonly streamId: number | undefined;
      readonly tracks: readonly SoundTrack[];
    }
  | { readonly kind: "soundOffset"; readonly ms: number }
  /** The file's own offset for the person (D537): every person's, and their own where they keep one. */
  | {
      readonly kind: "fileSoundOffset";
      readonly everyonesMs: number;
      readonly ownMs: number | undefined;
    }
  /** The film's channel: its level from 0 to 1, and whether it is muted (D440 §2). */
  | { readonly kind: "channel"; readonly level: number; readonly isMuted: boolean }
  /** The range the device plays sound at (D336 §2, §5; D598 §3). */
  | { readonly kind: "soundRange"; readonly range: PlayerSoundRange };

/** The page's sound controls, as one panel. */
export interface SoundPanel {
  /** How the film sounds now, as its controls stand; undefined while none is drawn. */
  readonly read: () => PlaybackSound | undefined;
  /** Calls listener at each change of how the controls stand; returns the unsubscribing. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Hands a remote's choice to the control it is of. */
  readonly choose: (choice: SoundChoice) => void;
}

/** What a control does with the panel: says how it stands, and hears the remote's choices of it. */
interface SoundPanelControls {
  readonly show: (part: SoundPart) => void;
  readonly hide: (kind: SoundPart["kind"]) => void;
  readonly hear: (kind: SoundPart["kind"], listener: (choice: SoundChoice) => void) => () => void;
}

/** A panel with no control drawn yet. */
export function newSoundPanel(): SoundPanel & SoundPanelControls {
  const parts = new Map<SoundPart["kind"], SoundPart>();
  const listeners = new Set<() => void>();
  const choosers = new Map<SoundPart["kind"], Set<(choice: SoundChoice) => void>>();
  const changed = (): void => {
    for (const listener of listeners) {
      listener();
    }
  };
  return {
    read: () => {
      if (parts.size === 0) {
        return undefined;
      }
      const boost = parts.get("boost");
      const levelling = parts.get("levelling");
      const offset = parts.get("soundOffset");
      const film = parts.get("channel");
      return {
        isBoostOn: boost?.kind === "boost" ? boost.isOn : undefined,
        isLevellingOn: levelling?.kind === "levelling" && levelling.isOn,
        ...audioOf(parts.get("audioTrack")),
        soundOffsetMs: offset?.kind === "soundOffset" ? offset.ms : undefined,
        ...(film?.kind === "channel"
          ? { channels: [{ channel: "film", level: film.level, isMuted: film.isMuted }] }
          : {}),
        ...fileOffsetOf(parts.get("fileSoundOffset")),
        ...rangeOf(parts.get("soundRange")),
      };
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    choose: (choice) => {
      for (const listener of choosers.get(choice.kind) ?? []) {
        listener(choice);
      }
    },
    show: (part) => {
      parts.set(part.kind, part);
      changed();
    },
    hide: (kind) => {
      if (parts.delete(kind)) {
        changed();
      }
    },
    hear: (kind, listener) => {
      const each = choosers.get(kind) ?? new Set();
      choosers.set(kind, each);
      each.add(listener);
      return () => each.delete(listener);
    },
  };
}

/** The Play page's panel, for its controls; undefined on a page with none. */
export const SoundPanelContext: Context<(SoundPanel & SoundPanelControls) | undefined> =
  createContext<(SoundPanel & SoundPanelControls) | undefined>(undefined);

/**
 * Has one control of the page's sound panel say how it stands, part, while it is drawn or offered,
 * and carry out the remote's choice of it by onChosen, as its own press. An undefined part is a
 * control not offered, which the panel does not show.
 */
export function useSoundPart(
  part: SoundPart | undefined,
  onChosen: (choice: SoundChoice) => void,
): void {
  const panel = use(SoundPanelContext);
  const chosenRef = useLatest(onChosen);
  const kind = part?.kind;
  const { isOn, streamId, tracks, ms, level, isMuted, ownMs, range } = fieldsOf(part);
  useEffect(() => {
    if (kind !== undefined) {
      panel?.show(partOf(kind, { isOn, streamId, tracks, ms, level, isMuted, ownMs, range }));
    }
  }, [panel, kind, isOn, streamId, tracks, ms, level, isMuted, ownMs, range]);
  useEffect(() => {
    if (panel === undefined || kind === undefined) {
      return undefined;
    }
    const unhear = panel.hear(kind, (choice) => {
      chosenRef.current(choice);
    });
    return () => {
      unhear();
      panel.hide(kind);
    };
  }, [panel, kind, chosenRef]);
}

/** A part's fields apart, as useSoundPart keeps them for its effect's dependencies. */
interface PartFields {
  readonly isOn: boolean | undefined;
  readonly streamId: number | undefined;
  readonly tracks: readonly SoundTrack[] | undefined;
  readonly ms: number | undefined;
  readonly level: number | undefined;
  readonly isMuted: boolean | undefined;
  /** A file's own offset; its every person's is ms. */
  readonly ownMs: number | undefined;
  readonly range: PlayerSoundRange | undefined;
}

const noFields: PartFields = {
  isOn: undefined,
  streamId: undefined,
  tracks: undefined,
  ms: undefined,
  level: undefined,
  isMuted: undefined,
  ownMs: undefined,
  range: undefined,
};

/** A part's fields, each undefined where it is not of that part's kind. */
function fieldsOf(part: SoundPart | undefined): PartFields {
  switch (part?.kind) {
    case undefined:
      return noFields;
    case "boost":
    case "levelling":
      return { ...noFields, isOn: part.isOn };
    case "audioTrack":
      return { ...noFields, streamId: part.streamId, tracks: part.tracks };
    case "soundOffset":
      return { ...noFields, ms: part.ms };
    case "fileSoundOffset":
      return { ...noFields, ms: part.everyonesMs, ownMs: part.ownMs };
    case "channel":
      return { ...noFields, level: part.level, isMuted: part.isMuted };
    case "soundRange":
      return { ...noFields, range: part.range };
  }
}

/** A part from its fields (fieldsOf). */
function partOf(kind: SoundPart["kind"], fields: PartFields): SoundPart {
  switch (kind) {
    case "audioTrack":
    case "channel":
    case "soundRange":
      return chosenPartOf(kind, fields);
    case "soundOffset":
      return { kind, ms: fields.ms ?? 0 };
    case "fileSoundOffset":
      return { kind, everyonesMs: fields.ms ?? 0, ownMs: fields.ownMs };
    case "boost":
    case "levelling":
      return { kind, isOn: fields.isOn === true };
  }
}

/** A part chosen among several from its fields: the audio track, the film's level, the range. */
function chosenPartOf(
  kind: "audioTrack" | "channel" | "soundRange",
  fields: PartFields,
): SoundPart {
  switch (kind) {
    case "audioTrack":
      return { kind, streamId: fields.streamId, tracks: fields.tracks ?? [] };
    case "channel":
      return { kind, level: fields.level ?? 1, isMuted: fields.isMuted === true };
    case "soundRange":
      return { kind, range: fields.range ?? "full" };
  }
}

/** The file's own timing as the panel reads it (D537): none where nothing draws it. */
function fileOffsetOf(part: SoundPart | undefined): Pick<PlaybackSound, "fileSoundOffset"> {
  return part?.kind === "fileSoundOffset"
    ? { fileSoundOffset: { everyonesMs: part.everyonesMs, ownMs: part.ownMs } }
    : {};
}

/** The device's range as the panel reads it (D598 §3): none where nothing offers it. */
function rangeOf(part: SoundPart | undefined): Pick<PlaybackSound, "soundRange"> {
  return part?.kind === "soundRange" ? { soundRange: part.range } : {};
}

/** The audio track's part of the sound as the panel reads it: none where no menu is drawn. */
function audioOf(
  part: SoundPart | undefined,
): Pick<PlaybackSound, "audioStreamId" | "audioTracks"> {
  return part?.kind === "audioTrack"
    ? { audioStreamId: part.streamId, audioTracks: part.tracks }
    : { audioStreamId: undefined, audioTracks: [] };
}
