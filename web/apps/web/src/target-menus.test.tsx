// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { SessionVoiceContext } from "./session-voice.ts";
import "./i18n.ts";

import type { TogetherVoice, VoiceSnapshot } from "@orpheum/sdk/together-voice";
import { act, createRef, useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type { PlaybackTarget, PlayerSound, TargetChoices } from "./playback-target.ts";
import { PlayerMenusContext } from "./player-menus.tsx";
import { TargetMenus } from "./target-menus.tsx";
import { buttonNamed, click, enter, mount, type Mounted } from "./test-dom.tsx";
import { tracksNoting, ways } from "./test-player-menus.tsx";
import { withServices } from "./test-services.tsx";
import type { VoiceInUse } from "./use-voice.ts";
import { PlayerTracksContext } from "./player-tracks-context.ts";
import { casteeTracksOf, hereTracksOf, noTracks } from "./target-tracks.ts";
import { setVoicesBalance, voicesBalance, voicesGainAt } from "./voices-balance.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const sound: PlayerSound = {
  volume: 0.5,
  isMuted: false,
  canSetVolume: true,
  setVolume: () => undefined,
  setMuted: () => undefined,
};

/** The video here's tracks as its target holds them, each choice noted in chosen. */
function hereTracksNoting(chosen: Parameters<typeof tracksNoting>[0]): PlaybackTarget["tracks"] {
  return hereTracksOf(tracksNoting(chosen), (track) => track.language);
}

/**
 * A target playing at a minute, its choices choices, its sound filmSound: sound unless given, none
 * where undefined is given, as a castee that says no film channel; here, the page's tracks, as the
 * video here's target holds them (useHereTracks), none on a castee.
 */
function targetOf(
  choices: TargetChoices,
  ...filmSound: [PlayerSound | undefined] | []
): PlaybackTarget {
  return {
    positionMs: 60_000,
    reportedPositionMs: 60_000,
    durationMs: 600_000,
    isPaused: false,
    isReady: true,
    playOrPause: () => undefined,
    seekTo: () => undefined,
    sound: filmSound.length === 0 ? sound : filmSound[0],
    kind: choices.kind,
    choices,
    tracks: choices.kind === "here" ? hereTracksNoting({ subtitles: [], audio: [] }) : noTracks,
  };
}

/** The menus over target, the film's tracks around them as on the Play page, in voice's session. */
async function drawn(target: PlaybackTarget, voice?: VoiceInUse): Promise<HTMLElement> {
  mounted = await mount(
    withServices(
      <SessionVoiceContext value={voice}>
        <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
          <PlayerMenusContext value={ways}>
            <TargetMenus
              target={target}
              shown={["volume", "sound", "subtitles", "audio", "more"]}
            />
          </PlayerMenusContext>
        </PlayerTracksContext>
      </SessionVoiceContext>,
    ),
  );
  return mounted.container;
}

/** A Watch Together session's voice with partners in it, each gain set noted in set. */
function voiceWith(
  partners: readonly { readonly memberId: number; readonly name: string }[],
  set: [number, number][] = [],
): VoiceInUse {
  const snapshot = { status: "off", partners, partnerGains: {} } as unknown as VoiceSnapshot;
  const voice = {
    setPartnerGain: (memberId: number, gain: number) => {
      set.push([memberId, gain]);
    },
  } as unknown as TogetherVoice;
  return {
    credential: "menus-test",
    voice,
    snapshot,
    tap: { isWaiting: false, play: () => undefined },
  };
}

const castee: TargetChoices = {
  kind: "castee",
  playback: { delivery: "direct" },
  connection: undefined,
  report: undefined,
};

describe("the menus over the playback target (D555 §8, §10)", () => {
  // A cast begun or ended swaps the target under the menus; its tracks are said, never chosen, so
  // neither the video here nor the castee is sent a choice no one made (D903 §3).
  it("chooses no track or subtitles here or on a castee as the target swaps between them (D903 §3)", async () => {
    const chosen = { subtitles: [] as (string | undefined)[], audio: [] as number[] };
    const sent: unknown[] = [];
    const connection = {
      chooseSound: (choice: unknown) => {
        sent.push(choice);
      },
      subscribeToSoundChoices: () => () => undefined,
      choosePicture: (choice: unknown) => {
        sent.push(choice);
      },
      subscribeToPictureChoices: () => () => undefined,
    };
    const here: PlaybackTarget = {
      ...targetOf({ kind: "here", videoRef: createRef() }),
      tracks: hereTracksNoting(chosen),
    };
    const onCastee: PlaybackTarget = {
      ...targetOf(castee),
      tracks: casteeTracksOf(
        {
          playback: {
            delivery: "converted",
            playbackId: 77,
            sound: { audioStreamId: 81 },
            picture: { subtitleKey: "s7", canPlayOriginal: false },
          },
          listed: {
            playbackId: 77,
            audioTracks: [
              { streamId: 80, language: "en", kind: "plain" },
              { streamId: 81, language: "fr", kind: "plain" },
            ],
            subtitles: [{ streamId: 7, language: "fr", isForced: false, isHearingImpaired: false }],
          },
          connection,
          problem: undefined,
        },
        () => "French",
      ),
    };
    let swap: ((target: PlaybackTarget) => void) | undefined;
    function Swapping(): JSX.Element {
      const [target, setTarget] = useState(here);
      swap = setTarget;
      return (
        <TargetMenus target={target} shown={["volume", "sound", "subtitles", "audio", "more"]} />
      );
    }
    mounted = await mount(
      withServices(
        <PlayerTracksContext value={tracksNoting(chosen)}>
          <PlayerMenusContext value={ways}>
            <Swapping />
          </PlayerMenusContext>
        </PlayerTracksContext>,
      ),
    );
    for (const target of [onCastee, here, onCastee]) {
      await act(async () => {
        swap?.(target);
        await Promise.resolve();
      });
    }

    expect(chosen).toEqual({ subtitles: [], audio: [] });
    expect(sent).toEqual([]);
  });

  it("draws the video's menus over the video here, 🔊 its sound and its subtitle tracks", async () => {
    const menus = await drawn(targetOf({ kind: "here", videoRef: createRef() }));

    expect(buttonNamed(menus, "Sound")).toBeDefined();
    expect(menus.querySelector('[aria-label^="Audio"]')).not.toBeNull();
  });

  it("draws over a castee only what it says, no 🔊, ⚙ its For testers alone, and none of the video's tracks", async () => {
    // A castee that says no film channel, nor any Sound row (D820 §1).
    const menus = await drawn(
      targetOf(
        {
          kind: "castee",
          playback: { delivery: "direct" },
          connection: undefined,
          report: undefined,
        },
        undefined,
      ),
    );

    expect(buttonNamed(menus, "Sound")).toBeUndefined();
    expect(menus.querySelector('[aria-label^="Audio"]')).toBeNull();
    // ⚙ holds no Sound (D774 §12) and, with no Report a problem, For testers over the castee alone (D851 §1).
    await click(buttonNamed(menus, "Settings"));
    expect(
      [...menus.querySelectorAll('dialog .list-box [role="button"]')].map(
        (each) => each.textContent,
      ),
    ).toEqual(["For testers"]);
  });

  it("draws 🔊 over a castee in a Watch Together session with others' voices, the Voices ↔ Film slider in it (the owner, 2026-11-26; D768 §5)", async () => {
    const set: [number, number][] = [];
    const menus = await drawn(targetOf(castee), voiceWith([{ memberId: 2, name: "Dan" }], set));

    await click(buttonNamed(menus, "Sound"));
    expect(document.querySelector('input[aria-label="Dan\'s voice"]')).toBeNull();
    await enter(document.querySelector('input[aria-label="Voices ↔ Film"]'), "40");
    expect(voicesBalance()).toBeCloseTo(0.4);
    expect(voicesGainAt(voicesBalance())).toBeGreaterThan(0);
    expect(set).toEqual([]);
    setVoicesBalance(0.5);
  });

  it("draws 🔊 over a castee in a session where no one else's voice is to be mixed, the film's slider alone in it (D820 §1)", async () => {
    const menus = await drawn(targetOf(castee), voiceWith([]));

    await click(buttonNamed(menus, "Sound"));
    expect(document.querySelector('dialog input[aria-label="Volume"]')).not.toBeNull();
    expect(document.querySelector('input[aria-label="Voices ↔ Film"]')).toBeNull();
  });
});
