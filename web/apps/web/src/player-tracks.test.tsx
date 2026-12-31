// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { soundEarlierMsOf } from "@orpheum/player";
import { act, createRef, use, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PlayerTracksProvider } from "./player-tracks.tsx";
import { forgetSoundOffsetSetInThisTab } from "./sound-delay.tsx";
import { newSoundPanel, SoundPanelContext } from "./sound-panel.ts";
import { mount, servedBy, type Heard, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";

/** A sound not measured, which levelling leaves as it is. */
const unlevelled = { levelling: { isMeasured: false, gainDb: 0 }, carriedGainDb: 0 };

/** A film with two audio tracks, starting with the first. */
const english = { streamId: 1, audioTrackIndex: 0, language: "en", kind: "plain" as const };
const french = { streamId: 2, audioTrackIndex: 1, language: "fr", kind: "plain" as const };
const tracks = [english, french];

/** What a piece over the film reads of the tracks, as the menus do: the audio track chosen, as text. */
function ChosenAudio(): JSX.Element {
  return <output>{String(use(PlayerTracksContext)?.audio.chosenStreamId)}</output>;
}

describe("the film's track choices, held around the stage (player-tracks.tsx)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    forgetSoundOffsetSetInThisTab();
    document.body.replaceChildren();
  });

  // A drop-down draws its menu only while open, and a cast's receiver draws none, so the remote's
  // sound controls must not depend on a menu or switch being drawn (plans/player-overlay.md §6).
  it("shows and works a cast's remote's sound with no menu or switch drawn", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "PUT /me/preferences": [204, undefined],
        "PUT /files/4/preferences": [204, undefined],
        // The sound is not measured, so the provider asks how long measuring it will take.
        "GET /files/4/waits": [200, {}],
      },
      heard,
    );
    const panel = newSoundPanel();
    const switched = vi.fn();
    const chosen = vi.fn();
    mounted = await mount(
      withServices(
        <SoundPanelContext value={panel}>
          <PlayerTracksProvider
            fileId={4}
            decision={directDecision({ audioTracks: tracks, startingAudioStreamId: 1 })}
            videoRef={createRef()}
            level={unlevelled}
            onAudioChosen={chosen}
            boost={{ isInitiallyOn: false, onSwitched: switched, isOffered: true }}
          >
            <ChosenAudio />
          </PlayerTracksProvider>
        </SoundPanelContext>,
        services,
      ),
    );
    expect(mounted.container.querySelector("select, input")).toBeNull();
    expect(panel.read()).toEqual({
      isBoostOn: false,
      soundOffsetMs: 0,
      audioStreamId: 1,
      audioTracks: [
        { streamId: 1, language: "en", kind: "plain" },
        { streamId: 2, language: "fr", kind: "plain" },
      ],
    });

    // Each choice the remote sends comes as its own message, the page drawn again between them.
    for (const choice of [
      { kind: "boost", isOn: true },
      { kind: "audioTrack", streamId: 2 },
    ] as const) {
      await act(async () => {
        panel.choose(choice);
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    expect(switched).toHaveBeenCalledWith(true);
    // The track chosen plays with the boost as it then stands.
    expect(chosen).toHaveBeenCalledWith(tracks[1], true, "remote");
    expect(heard).toContainEqual({
      methodAndPath: "PUT /me/preferences",
      body: { isDialogueBoostOn: true },
    });
    expect(heard).toContainEqual({
      methodAndPath: "PUT /files/4/preferences",
      body: { audioChoice: { streamId: 2 } },
    });
    expect(panel.read()).toMatchObject({ isBoostOn: true, audioStreamId: 2 });
    // A piece over the film sees the choice the remote made.
    expect(mounted.container.querySelector("output")?.textContent).toBe("2");
  });

  // A press repeated, a remote's choice sent twice: the track playing chosen again plays nothing
  // again and keeps nothing (D903 §3).
  it("chooses nothing for a second choice of the track playing or the subtitles showing, keeping no preference and playing nothing (D903 §3)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "PUT /files/4/preferences": [204, undefined],
        "GET /files/4/waits": [200, {}],
      },
      heard,
    );
    const panel = newSoundPanel();
    const chosen = vi.fn();
    let seen: PlayerTracks | undefined;
    function Probe(): null {
      seen = use(PlayerTracksContext);
      return null;
    }
    mounted = await mount(
      withServices(
        <SoundPanelContext value={panel}>
          <PlayerTracksProvider
            fileId={4}
            decision={directDecision({ audioTracks: tracks, startingAudioStreamId: 1 })}
            videoRef={createRef()}
            level={unlevelled}
            onAudioChosen={chosen}
            boost={{ isInitiallyOn: false, onSwitched: vi.fn(), isOffered: true }}
          >
            <Probe />
          </PlayerTracksProvider>
        </SoundPanelContext>,
        services,
      ),
    );
    const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
    // The first track plays with none chosen; the subtitles are off.
    await act(async () => {
      seen?.audio.choose(english, "menu");
      seen?.subtitles.choose(undefined);
      panel.choose({ kind: "audioTrack", streamId: 1 });
      await settle();
    });
    expect(chosen).not.toHaveBeenCalled();
    expect(heard.filter((each) => each.methodAndPath === "PUT /files/4/preferences")).toEqual([]);

    // The second track chosen twice plays once and is kept once.
    await act(async () => {
      seen?.audio.choose(french, "menu");
      await settle();
    });
    await act(async () => {
      seen?.audio.choose(french, "menu");
      panel.choose({ kind: "audioTrack", streamId: 2 });
      await settle();
    });
    expect(chosen.mock.calls).toEqual([[french, false, "menu"]]);
    expect(heard.filter((each) => each.methodAndPath === "PUT /files/4/preferences")).toEqual([
      { methodAndPath: "PUT /files/4/preferences", body: { audioChoice: { streamId: 2 } } },
    ]);
  });

  it("shows the remote no boost where the sound offers none", async () => {
    const panel = newSoundPanel();
    mounted = await mount(
      withServices(
        <SoundPanelContext value={panel}>
          <PlayerTracksProvider
            fileId={4}
            decision={directDecision()}
            videoRef={createRef()}
            level={unlevelled}
            onAudioChosen={vi.fn()}
            boost={{ isInitiallyOn: true, onSwitched: vi.fn(), isOffered: false }}
          >
            {null}
          </PlayerTracksProvider>
        </SoundPanelContext>,
        servedBy({ "GET /files/4/waits": [200, {}] }),
      ),
    );
    expect(panel.read()?.isBoostOn).toBeUndefined();
  });

  // The owner's TCL TV, 2026-12-14: a film started with no offset, and its sound jumped by the whole
  // of the device's as the Sound menu, whose control alone applied it, first opened.
  it("plays the sound at the device's timing and the file's from the start, no Sound menu drawn, and moves it as a cast's remote does", async () => {
    const panel = newSoundPanel();
    const videoRef = { current: document.createElement("video") };
    mounted = await mount(
      withServices(
        <SoundPanelContext value={panel}>
          <PlayerTracksProvider
            fileId={4}
            decision={directDecision({
              soundOffsetMs: -300,
              fileSoundOffsetMs: 100,
            })}
            videoRef={videoRef}
            level={unlevelled}
            onAudioChosen={vi.fn()}
            boost={{ isInitiallyOn: false, onSwitched: vi.fn(), isOffered: false }}
          >
            {null}
          </PlayerTracksProvider>
        </SoundPanelContext>,
        servedBy({ "GET /files/4/waits": [200, {}] }),
      ),
    );
    // 300 ms earlier for the device, 100 ms later for the file.
    expect(soundEarlierMsOf(videoRef.current)).toBe(200);
    expect(panel.read()?.soundOffsetMs).toBe(-300);
    await act(async () => {
      panel.choose({ kind: "soundOffset", ms: -350 });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(soundEarlierMsOf(videoRef.current)).toBe(250);
    expect(panel.read()?.soundOffsetMs).toBe(-350);
  });
});
