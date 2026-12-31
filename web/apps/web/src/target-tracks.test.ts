// SPDX-License-Identifier: MPL-2.0

import type { PictureChoice } from "@orpheum/sdk/playback-picture";
import type { SoundChoice } from "@orpheum/sdk/playback-sound";
import type { PlaybackReport } from "@orpheum/sdk/together";
import type { PlaybackTracks } from "@orpheum/sdk/playback-tracks";
import {
  englishSubtitleTrackWords,
  subtitleTrackLabel,
  type LabelledSubtitle,
} from "@orpheum/sdk/subtitle-track";
import { describe, expect, it } from "vitest";

import type { AudioTrack } from "./audio-track.ts";
import type { ReceiverChoices } from "./cast-remote-keep.ts";
import type { TargetTracks } from "./playback-target.ts";
import type { PlayerTracks } from "./player-tracks-context.ts";
import type { SubtitleTrack } from "./subtitle-choice.ts";
import { casteeTracksOf, hereTracksOf, noTracks } from "./target-tracks.ts";

function subtitleTrack(overrides: Partial<SubtitleTrack>): SubtitleTrack {
  return {
    streamId: 5,
    language: "en",
    isDefault: false,
    isForced: false,
    isHearingImpaired: false,
    assUrl: "/api/v1/bytes/media/sub/t/5.ass",
    vttUrl: "/api/v1/bytes/media/sub/t/5.vtt",
    ...overrides,
  };
}

const audioTracks: readonly AudioTrack[] = [
  { streamId: 80, audioTrackIndex: 0, language: "en", kind: "plain" },
  { streamId: 81, audioTrackIndex: 1, language: "fr", kind: "commentary", containerTitle: "Notes" },
];

/** What a test's tracks were asked to do, in order. */
type Asked = string[];

/** The page's tracks, an English and a French subtitle and one with no key, noting what is asked in asked. */
function hereTracks(
  asked: Asked,
  chosen: { readonly streamId?: number; readonly key?: string; readonly offsetMs?: number } = {},
): PlayerTracks {
  return {
    subtitles: {
      tracks: [
        subtitleTrack({}),
        subtitleTrack({ streamId: 7, language: "fr" }),
        subtitleTrack({ streamId: 0, language: "de" }),
      ],
      chosenTrackKey: chosen.key,
      choose: (key) => {
        asked.push(`subtitles ${key ?? "off"}`);
      },
      offsetMs: chosen.offsetMs ?? 0,
      shiftOffset: (stepMs) => {
        asked.push(`shift ${String(stepMs)}`);
      },
      style: "full",
      chooseStyle: (style) => {
        asked.push(`style ${style}`);
      },
      failure: undefined,
    },
    audio: {
      tracks: audioTracks,
      chosenStreamId: chosen.streamId,
      choose: (track, askedBy) => {
        asked.push(`audio ${String(track.streamId)} by ${askedBy}`);
      },
      problem: undefined,
    },
    level: { levelling: { isMeasured: true, gainDb: -2 }, carriedGainDb: 0 },
    boost: undefined,
  };
}

/** Names a track by its language, as a test labels it. */
function labelOf(track: SubtitleTrack): string {
  return `[${track.language}]`;
}

describe("the video here's tracks as its target holds them (hereTracksOf, D903 §1)", () => {
  it("lists the page's audio tracks as a castee says them, the chosen one current", () => {
    const tracks = hereTracksOf(hereTracks([], { streamId: 81 }), labelOf);

    expect(tracks.audio?.tracks).toEqual([
      { streamId: 80, language: "en", kind: "plain" },
      { streamId: 81, language: "fr", kind: "commentary", containerTitle: "Notes" },
    ]);
    expect(tracks.audio?.currentStreamId).toBe(81);
  });

  it("makes the first audio track current where none is chosen, as it plays with none chosen", () => {
    expect(hereTracksOf(hereTracks([]), labelOf).audio?.currentStreamId).toBe(80);
  });

  it("lists the subtitles by key and the label given, the chosen one current, a track with no key left out (D903 §2)", () => {
    const tracks = hereTracksOf(hereTracks([], { key: "s7", offsetMs: 300 }), labelOf);

    expect(tracks.subtitles?.tracks).toEqual([
      { key: "s5", label: "[en]" },
      { key: "s7", label: "[fr]" },
    ]);
    expect(tracks.subtitles?.currentKey).toBe("s7");
    expect(tracks.subtitles?.offsetMs).toBe(300);
    expect(tracks.subtitles?.style?.current).toBe("full");
  });

  it("says the subtitles off where none is chosen", () => {
    expect(hereTracksOf(hereTracks([]), labelOf).subtitles?.currentKey).toBeUndefined();
  });

  it("chooses through the page's tracks: an audio track by its stream, subtitles by key or off, their timing as a step from where it stands, and their style", () => {
    const asked: Asked = [];
    const tracks = hereTracksOf(hereTracks(asked, { offsetMs: 300 }), labelOf);

    tracks.audio?.choose(81, "remote");
    tracks.audio?.choose(99, "menu");
    tracks.subtitles?.choose("s7", "menu");
    tracks.subtitles?.choose(undefined, "menu");
    tracks.subtitles?.setOffsetMs(-200);
    tracks.subtitles?.style?.choose("simple");

    expect(asked).toEqual([
      "audio 81 by remote",
      "subtitles s7",
      "subtitles off",
      "shift -500",
      "style simple",
    ]);
  });

  it("says why keeping failed, the audio's or the subtitles'", () => {
    const page = hereTracks([]);
    const failing = { ...page, subtitles: { ...page.subtitles, failure: "Not kept" } };

    expect(hereTracksOf(page, labelOf).problem).toBeUndefined();
    expect(hereTracksOf(failing, labelOf).problem).toBe("Not kept");
  });

  it("holds no tracks outside a film's tracks", () => {
    expect(hereTracksOf(undefined, labelOf)).toEqual(noTracks);
  });
});

/** A castee's connection, noting each choice sent through it in sent. */
function connectionNoting(sent: string[]): ReceiverChoices {
  return {
    chooseSound: (choice: SoundChoice) => {
      sent.push(JSON.stringify(choice));
    },
    subscribeToSoundChoices: () => () => undefined,
    choosePicture: (choice: PictureChoice) => {
      sent.push(JSON.stringify(choice));
    },
    subscribeToPictureChoices: () => () => undefined,
  };
}

/** A castee's report of playback 77: the second audio track playing, the first subtitles showing. */
const report: PlaybackReport = {
  delivery: "converted",
  playbackId: 77,
  sound: { audioStreamId: 81 },
  picture: { subtitleKey: "s5", subtitleOffsetMs: -400, canPlayOriginal: false },
};

/** The tracks the core sent for playback 77: two audio tracks, and a file's and a fetched subtitle. */
const listed: PlaybackTracks = {
  playbackId: 77,
  audioTracks: [
    { streamId: 80, language: "en", kind: "plain" },
    { streamId: 81, language: "fr", kind: "plain" },
  ],
  subtitles: [
    { streamId: 5, language: "en", isForced: false, isHearingImpaired: true },
    {
      fetchedSubtitleId: 7,
      language: "fr",
      title: "A release",
      isForced: false,
      isHearingImpaired: false,
    },
    { language: "de", isForced: false, isHearingImpaired: false },
  ],
};

/** A labeller in the viewer's language, German here, by the English words. */
const inGerman = (track: LabelledSubtitle): string =>
  subtitleTrackLabel(track, "de", englishSubtitleTrackWords);

/** casteeTracksOf over the tracks listed, labelled in German. */
function tracksOf(
  playback: PlaybackReport | undefined,
  connection: ReceiverChoices | undefined,
  problem: string | undefined,
): TargetTracks {
  return casteeTracksOf({ playback, listed, connection, problem }, inGerman);
}

describe("a castee's tracks as the core lists them and it reports them (casteeTracksOf, D903 §1, D905)", () => {
  it("lists the core's tracks for its playback and the current of each as it says them", () => {
    const tracks = tracksOf(report, connectionNoting([]), undefined);

    expect(tracks.audio?.tracks).toBe(listed.audioTracks);
    expect(tracks.audio?.currentStreamId).toBe(81);
    expect(tracks.subtitles?.tracks.map((each) => each.key)).toEqual(["s5", "f7"]);
    expect(tracks.subtitles?.currentKey).toBe("s5");
    expect(tracks.subtitles?.offsetMs).toBe(-400);
    expect(tracks.subtitles?.style).toBeUndefined();
  });

  // The castee sends no label: each remote names a track in its own viewer's language (D905 §2).
  it("names each subtitle in the viewer's language, as the Play page names it (D905 §2)", () => {
    const tracks = tracksOf(report, connectionNoting([]), undefined);

    expect(tracks.subtitles?.tracks.map((each) => each.label)).toEqual([
      "Englisch · for the deaf and hard of hearing",
      "Französisch · A release · downloaded, unverified",
    ]);
  });

  it("lists none of another playback's tracks than the one the castee says it plays (D905 §1)", () => {
    const tracks = tracksOf({ ...report, playbackId: 78 }, connectionNoting([]), undefined);

    expect(tracks.audio?.tracks).toEqual([]);
    expect(tracks.subtitles?.tracks).toEqual([]);
  });

  it("says the subtitles off and in step where it says no key and no timing", () => {
    const picture = { canPlayOriginal: false };
    const tracks = tracksOf({ ...report, picture }, connectionNoting([]), undefined);

    expect(tracks.subtitles?.currentKey).toBeUndefined();
    expect(tracks.subtitles?.offsetMs).toBe(0);
  });

  it("sends each choice to the castee through the connection", () => {
    const sent: string[] = [];
    const tracks = tracksOf(report, connectionNoting(sent), undefined);

    tracks.audio?.choose(80, "menu");
    tracks.subtitles?.choose("s7", "remote");
    tracks.subtitles?.choose(undefined, "menu");
    tracks.subtitles?.setOffsetMs(200);

    expect(sent).toEqual([
      JSON.stringify({ kind: "audioTrack", streamId: 80 }),
      JSON.stringify({ kind: "subtitles", key: "s7" }),
      JSON.stringify({ kind: "subtitles" }),
      JSON.stringify({ kind: "subtitleOffset", ms: 200 }),
    ]);
  });

  // The report lags a press: a press back to the track it says, made before it says the press
  // before, must still go. The castee ignores a choice of what it plays (D905 §6).
  it("sends every choice, of the audio track or subtitles the castee says it plays too (D905 §6)", () => {
    const sent: string[] = [];
    const tracks = tracksOf(report, connectionNoting(sent), undefined);

    tracks.audio?.choose(80, "menu");
    tracks.audio?.choose(81, "menu");
    tracks.subtitles?.choose("s7", "remote");
    tracks.subtitles?.choose("s5", "remote");

    expect(sent).toEqual([
      JSON.stringify({ kind: "audioTrack", streamId: 80 }),
      JSON.stringify({ kind: "audioTrack", streamId: 81 }),
      JSON.stringify({ kind: "subtitles", key: "s7" }),
      JSON.stringify({ kind: "subtitles", key: "s5" }),
    ]);
  });

  it("holds no tracks before the castee reports, nor the audio or subtitles it does not say (D555 §10)", () => {
    const connection = connectionNoting([]);

    expect(tracksOf(undefined, connection, undefined)).toEqual(noTracks);
    expect(tracksOf({ delivery: "direct" }, connection, undefined)).toEqual(noTracks);
    expect(tracksOf({ ...report, sound: undefined }, connection, undefined).audio).toBeUndefined();
    expect(
      tracksOf({ ...report, picture: undefined }, connection, undefined).subtitles,
    ).toBeUndefined();
  });

  it("holds no tracks while there is no connection to send a choice over, and says why keeping failed", () => {
    expect(tracksOf(report, undefined, undefined)).toEqual(noTracks);
    expect(tracksOf(report, connectionNoting([]), "Not kept").problem).toBe("Not kept");
    expect(tracksOf(report, undefined, "Not kept").problem).toBe("Not kept");
  });
});
