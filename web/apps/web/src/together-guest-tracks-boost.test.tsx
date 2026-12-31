// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { PlayingSound, SoundChoiceCause } from "@orpheum/player";
import { act, use, useRef, useState, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FilmParts } from "./film-parts.ts";
import { IsGuestContext } from "./play-guest.ts";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { directDecision, unmeasuredSound } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import { GuestTracksProvider } from "./together-guest-tracks.tsx";

const english = { streamId: 1, audioTrackIndex: 0, language: "en", kind: "plain" as const };
const french = { streamId: 2, audioTrackIndex: 1, language: "fr", kind: "plain" as const };

/** A ladder's sound: English plain and boosted, French plain alone, its boost to be kept as given. */
function ladderSound(audioTrackIndex: number, isBoosted: boolean) {
  return {
    audioTrackIndex,
    isBoosted,
    codec: "aac",
    channelCount: 2,
    kbps: 96,
    isOriginal: false,
    ...unmeasuredSound,
  };
}

const decision = directDecision({
  audioTracks: [english, french],
  startingAudioStreamId: 1,
  preferences: {
    subtitleOffsetMs: 0,
    isDialogueBoostOn: true,
    isAutoplayOn: true,
    soundRangeMode: "full",
  },
  tracks: {
    ...directDecision().tracks,
    sounds: [ladderSound(0, false), ladderSound(0, true), ladderSound(1, false)],
  },
});

/** Hands on the tracks the guest's page holds, as a menu reads them. */
function Probe(props: { readonly onTracks: (tracks: PlayerTracks | undefined) => void }): null {
  props.onTracks(use(PlayerTracksContext));
  return null;
}

/** The guest's tracks over a ladder whose sound plays as each switch asks, the switches kept. */
function GuestOnALadder(props: {
  readonly played: string[];
  readonly onTracks: (tracks: PlayerTracks | undefined) => void;
}): JSX.Element {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [sound, setSound] = useState<PlayingSound>({ audioTrackIndex: 0, isBoosted: true });
  const ladder = {
    sound,
    playSound: (next: PlayingSound, cause: SoundChoiceCause) => {
      props.played.push(
        `${String(next.audioTrackIndex)}${next.isBoosted ? " boosted" : ""} ${cause}`,
      );
      setSound(next);
      return true;
    },
  } as unknown as NonNullable<FilmParts["ladder"]>;
  return (
    <GuestTracksProvider
      fileId={4}
      decision={decision}
      headers={{}}
      videoRef={videoRef}
      readLinkKbps={() => undefined}
      failure={undefined}
      ladder={ladder}
      sound={{ keeper: { read: vi.fn(), keep: () => Promise.resolve() }, onKept: vi.fn() }}
    >
      <Probe onTracks={props.onTracks} />
    </GuestTracksProvider>
  );
}

describe("a Watch Together guest's dialogue boost, across a track with none", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  // A track with no boosted mix is no choice to turn the boost off (the owner, 2026-12-31).
  it("plays the boosted mix again on a switch back, the boost left on", async () => {
    const played: string[] = [];
    let seen: PlayerTracks | undefined;
    mounted = await mount(
      withServices(
        <IsGuestContext value={true}>
          <GuestOnALadder
            played={played}
            onTracks={(tracks) => {
              seen = tracks;
            }}
          />
        </IsGuestContext>,
        servedBy({}, []),
      ),
    );
    for (const track of [french, english]) {
      await act(async () => {
        seen?.audio.choose(track, "menu");
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    expect(played).toEqual(["1 trackChosen", "0 boosted trackChosen"]);
    expect(seen?.boost?.isOn).toBe(true);
  });
});
