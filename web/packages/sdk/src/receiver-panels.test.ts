// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { toldTheCastHowItPlays, workedByTheRemote } from "./receiver-panels.ts";
import { createTogetherConnection, type TellsPlaybackAlone } from "./together-connection.ts";
import { playerSwitchedQualityEvent } from "./together-player-events.ts";
import {
  noRight,
  startingTuning,
  type PlaybackReport,
  type TogetherSocketListeners,
} from "./together.ts";

/** A cast's session as a receiver tells it how it plays: each report and the playback read. */
interface CastSession extends TellsPlaybackAlone {
  readonly reports: (PlaybackReport | undefined)[];
  readonly reads: () => (() => PlaybackReport | undefined) | undefined;
}

function castSession(): CastSession {
  const reports: (PlaybackReport | undefined)[] = [];
  let read: (() => PlaybackReport | undefined) | undefined;
  return {
    reports,
    reads: () => read,
    setPlayback: (next) => {
      read = next;
    },
    reportPlayback: () => {
      reports.push(read?.());
    },
  };
}

describe("a receiver's panels worked by its cast's remote (D555 §3)", () => {
  it("carries each choice out by its panel and tells the cast's session each change of it once (D905 §4)", () => {
    const chosen: string[] = [];
    let heardChoice: ((choice: string) => void) | undefined;
    let panelChanged: (() => void) | undefined;
    // A Chromecast's one session, whose video it leads and whose remote works it: its player's
    // state said, and its playback, as its follower says them.
    const sent: Record<string, unknown>[] = [];
    let listeners: TogetherSocketListeners | undefined;
    const cast = createTogetherConnection({
      credential: "c",
      monotonicMs: () => 1000,
      openSocket: (opened) => {
        listeners = opened;
        return {
          send: (text) => {
            sent.push(JSON.parse(text) as Record<string, unknown>);
          },
          close: () => undefined,
        };
      },
    });
    cast.open();
    listeners?.onOpen();
    listeners?.onMessage(
      JSON.stringify({
        type: "welcome",
        rights: noRight,
        tuning: startingTuning,
        seq: 1,
        memberId: 7,
        deviceId: 9,
        group: { state: "playing", positionMs: 0, rate: 1, fileId: 3 },
        roster: [],
      }),
    );
    let subtitleKey = "s1";
    cast.setPlayer(() => ({ fileId: 3, positionMs: 0, isPlaying: true, isBuffering: false }));
    cast.setPlayback(() => ({
      delivery: "converted",
      picture: { subtitleKey, canPlayOriginal: false },
    }));
    const stop = workedByTheRemote<string>(
      (listener) => {
        heardChoice = listener;
        return () => {
          heardChoice = undefined;
        };
      },
      {
        subscribe: (listener) => {
          panelChanged = listener;
          return () => {
            panelChanged = undefined;
          };
        },
        choose: (choice) => {
          chosen.push(choice);
          subtitleKey = choice;
          panelChanged?.();
        },
      },
      cast,
    );
    const before = sent.length;
    heardChoice?.("s2");
    expect(chosen).toEqual(["s2"]);
    expect(sent.slice(before)).toEqual([
      {
        type: "playback",
        playback: { delivery: "converted", picture: { subtitleKey: "s2", canPlayOriginal: false } },
      },
    ]);
    stop();
    expect(heardChoice).toBeUndefined();
    expect(panelChanged).toBeUndefined();
    cast.close();
  });

  it("tells the cast how its film plays, again at each quality its player began, until stopped", () => {
    const cast = castSession();
    const media = new EventTarget();
    const stop = toldTheCastHowItPlays(cast, media, { delivery: "converted" });
    expect(cast.reads()?.()).toEqual({ delivery: "converted" });
    media.dispatchEvent(
      new CustomEvent(playerSwitchedQualityEvent, {
        detail: { qualityKbps: 4200, linkEstimateKbps: 18_000 },
      }),
    );
    expect(cast.reports).toEqual([{ delivery: "converted", qualityKbps: 4200, linkKbps: 18_000 }]);
    stop();
    expect(cast.reads()).toBeUndefined();
    media.dispatchEvent(
      new CustomEvent(playerSwitchedQualityEvent, { detail: { qualityKbps: 1 } }),
    );
    expect(cast.reports).toHaveLength(1);
  });

  it("tells the cast the playback its film plays by, for the remote's report (proposals-2026-12-02 E6)", () => {
    const cast = castSession();
    const stop = toldTheCastHowItPlays(cast, new EventTarget(), {
      delivery: "direct",
      playbackId: 812,
    });
    expect(cast.reads()?.()).toEqual({ playbackId: 812, delivery: "direct" });
    stop();
  });
});
