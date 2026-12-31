// SPDX-License-Identifier: MPL-2.0

import { playTrackChosen } from "@orpheum/player";
import { useMemo, type JSX, type ReactNode } from "react";

import { useAudioChoice } from "./audio-tracks.ts";
import { useHasOwnAudioTracks, useOwnTrackChoice } from "./ladder-sound.ts";
import { useSoundRangeModeChoice } from "./sound-hooks.ts";
import { useThisDeviceSoundTiming } from "./sound-delay-hooks.ts";
import type { GuestSoundOf } from "./together-sound.ts";
import type { PlaybackDecision } from "./watching.ts";
import { useSubtitleChoice, useSubtitlesWorkedByARemote } from "./subtitle-choice.ts";
import type { FilmParts } from "./film-parts.ts";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";

import { useGuestsBoost } from "./together-guest-tracks-hooks.ts";

/**
 * The guest's own sound and subtitles (D471), held around the guest's stage for the Play page's
 * Subtitles and Sound menus to read (PlayerTracksContext), as the Play page's are, none of them
 * left under the film (the owner, 2026-11-26: "The tracks and sound timing and such should also be
 * put in their relative submenus, visible only when it makes sense"): the film's subtitles, drawn
 * over it; its audio tracks where another switches in place; and this device's sound timing, played
 * as This device's Audio delay leaves it (useThisDeviceSoundTiming, R62). Each choice is played and shown on this page
 * alone. Nothing is sent to the group, nothing is kept as a person's choice (IsGuestContext), and the
 * playback is told the sound playing by the membership. The audio track is not offered where the
 * element cannot switch it in place, the film played as it is on a browser that lists no tracks: a
 * guest cannot ask for the host's film again for a track. Levelling is not offered: it is a
 * person's own choice, kept by the server. The dialogue boost and the dynamic range are the guest's
 * (D598 §2), kept by their GuestSoundKeeper, as a person's own film offers them: the boost where
 * the ladder has a boosted mix, switched in place, or over the film's own surround sound, and any
 * range; a range, or the boost over the film's own sound, kept asks for the group's film again, its
 * sound then made for the guest. A cast's remote reads and works the subtitles, the audio track and
 * the timing whether or not a menu is drawn, as a receiver playing a guest's part draws none; the
 * boost and the range are worked on the guest's own page alone.
 */
export function GuestTracksProvider(
  props: FilmParts & {
    readonly fileId: number;
    readonly decision: PlaybackDecision;
    /** The guest's membership's authorization, by which the playback is told the sound playing. */
    readonly headers: Readonly<Record<string, string>>;
    readonly sound: GuestSoundOf;
    readonly children: ReactNode;
  },
): JSX.Element {
  const { fileId, decision, headers, videoRef, ladder } = props;
  const boost = useGuestsBoost(decision, ladder, props.sound);
  const { keeper, onKept } = props.sound;
  const soundRangeMode = useSoundRangeModeChoice(
    decision.preferences.soundRangeMode,
    (range) => {
      onKept({ kind: "soundRangeMode", mode: range });
    },
    (chosen) => keeper.keep({ soundRangeMode: chosen }),
  );
  const subtitles = useSubtitleChoice({
    fileId,
    tracks: decision.subtitles ?? [],
    preferences: decision.preferences,
    videoRef,
  });
  useSubtitlesWorkedByARemote(subtitles);
  const own = useOwnTrackChoice(decision, videoRef, { askAgain: staysAsItPlays, headers });
  const audio = useAudioChoice({
    fileId,
    decision,
    onChosen: (track, askedBy) => {
      if (ladder === undefined) {
        own.onAudioChosen(track);
        return;
      }
      const isBoostOn = ladder.sound?.isBoosted ?? false;
      playTrackChosen(
        { audioTrackIndex: track.audioTrackIndex, isBoostOn, tracks: decision.tracks, askedBy },
        { playSound: ladder.playSound, askAgain: staysAsItPlays },
      );
    },
  });
  const hasOwnAudioTracks = useHasOwnAudioTracks();
  const canSwitch = ladder !== undefined || hasOwnAudioTracks;
  useThisDeviceSoundTiming(videoRef);
  const tracks = useMemo(
    (): PlayerTracks => ({
      subtitles,
      audio: canSwitch ? audio : { ...audio, tracks: [] },
      level: own.level,
      boost,
      soundRangeMode,
    }),
    [subtitles, audio, canSwitch, own.level, boost, soundRangeMode],
  );
  return <PlayerTracksContext value={tracks}>{props.children}</PlayerTracksContext>;
}

/** What a guest's choice that cannot play in place does: nothing, the film playing on as it is. */
function staysAsItPlays(): void {
  // A guest cannot ask for the host's film again (D471).
}
