// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { CastSending } from "@orpheum/sdk/live-messages";
import type { PictureChoice } from "@orpheum/sdk/playback-picture";
import type { SoundChoice } from "@orpheum/sdk/playback-sound";
import type { PlaybackReport } from "@orpheum/sdk/together";
import { act, useEffect, useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useKeptByTheSender, type ReceiverChoices } from "./cast-remote-keep.ts";
import { IsGuestContext } from "./play-guest.ts";
import { mount, servedBy, settleUntil, type Heard, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A cast of file 7 to a receiver, a guest receiver where isGuestReceiver. */
function sendingTo(isGuestReceiver: boolean): CastSending {
  return {
    castId: 1,
    receiverDeviceId: 2,
    receiverName: "TV",
    fileId: 7,
    itemName: "",
    durationMs: 600_000,
    isAccepted: true,
    isGuestReceiver,
  };
}

/** A receiver's connection noting each choice sent to it. */
function connectionNoting(sent: string[]): ReceiverChoices {
  return {
    chooseSound: (choice: SoundChoice) => {
      sent.push(`sound ${choice.kind}`);
    },
    subscribeToSoundChoices: () => () => undefined,
    choosePicture: (choice: PictureChoice) => {
      sent.push(`picture ${choice.kind}`);
    },
    subscribeToPictureChoices: () => () => undefined,
  };
}

/** Has the receiver drawn last report its playback (Sends), once one is drawn. */
let reportPlayback: ((playback: PlaybackReport) => void) | undefined;

/** The receiver reports its playback: its audio track and subtitles playing. */
function receiverReports(audioStreamId: number, subtitleKey: string | undefined): void {
  act(() => {
    reportPlayback?.({
      delivery: "converted",
      sound: { audioStreamId, audioTracks: [] },
      picture: { subtitleKey, subtitles: [], canPlayOriginal: false },
    });
  });
}

/** Sends each of the remote's choices through the kept connection once it is drawn. */
function Sends(props: {
  readonly connection: ReceiverChoices;
  readonly sending: CastSending;
}): JSX.Element | null {
  const [playback, setPlayback] = useState<PlaybackReport | undefined>(undefined);
  useEffect(() => {
    reportPlayback = setPlayback;
  }, []);
  const kept = useKeptByTheSender(props.connection, props.sending, playback).connection;
  useEffect(() => {
    kept?.chooseSound({ kind: "boost", isOn: true });
    kept?.chooseSound({ kind: "audioTrack", streamId: 3 });
    kept?.chooseSound({ kind: "soundOffset", ms: 100 });
    kept?.choosePicture({ kind: "subtitles", key: "s4" });
    kept?.choosePicture({ kind: "subtitleOffset", ms: -1500 });
  }, [kept]);
  return null;
}

const answers = {
  "PUT /me/preferences": [204, {}],
  "PUT /files/7/preferences": [204, {}],
} as const;

async function sent(
  sending: CastSending,
  isGuest = false,
): Promise<{ sent: string[]; heard: Heard[] }> {
  const choices: string[] = [];
  const heard: Heard[] = [];
  mounted = await mount(
    withServices(
      <IsGuestContext value={isGuest}>
        <Sends connection={connectionNoting(choices)} sending={sending} />
      </IsGuestContext>,
      servedBy(answers, heard),
    ),
  );
  return { sent: choices, heard };
}

describe("a cast's remote keeping the person's choices (D465 §2)", () => {
  it("keeps each choice it sends a guest receiver, as the Play page keeps it, a track once the receiver's report shows it (D903 §5)", async () => {
    const { sent: choices, heard } = await sent(sendingTo(true));

    expect(choices).toEqual([
      "sound boost",
      "sound audioTrack",
      "sound soundOffset",
      "picture subtitles",
      "picture subtitleOffset",
    ]);
    await settleUntil(() => heard.length === 2);
    expect(heard.map((each) => each.body)).toEqual(
      expect.arrayContaining([{ isDialogueBoostOn: true }, { subtitleOffsetMs: -1500 }]),
    );
    receiverReports(3, "s4");
    await settleUntil(() => heard.length === 4);
    // Each keeps on its own, so they may be heard in any order.
    const kept = heard.map((each) => [each.methodAndPath, each.body]);
    expect(kept).toHaveLength(4);
    expect(kept).toEqual(
      expect.arrayContaining([
        ["PUT /me/preferences", { isDialogueBoostOn: true }],
        ["PUT /files/7/preferences", { audioChoice: { streamId: 3 } }],
        ["PUT /files/7/preferences", { subtitleChoice: { streamId: 4 } }],
        ["PUT /files/7/preferences", { subtitleOffsetMs: -1500 }],
      ]),
    );
  });

  it("keeps no track a guest receiver ignores, and the one its report shows (D903 §5)", async () => {
    const { heard } = await sent(sendingTo(true));
    await settleUntil(() => heard.length === 2);

    // The receiver plays the audio track chosen, but stays on subtitles off.
    receiverReports(3, undefined);
    await settleUntil(() => heard.length === 3);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(heard.map((each) => each.body)).toEqual(
      expect.arrayContaining([{ audioChoice: { streamId: 3 } }]),
    );
    expect(heard.map((each) => each.body)).not.toContainEqual({
      subtitleChoice: { streamId: 4 },
    });
    expect(heard).toHaveLength(3);
  });

  it("keeps none of a receiver signed in as the person, which keeps its own", async () => {
    const { sent: choices, heard } = await sent(sendingTo(false));

    expect(choices).toHaveLength(5);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(heard).toEqual([]);
  });

  it("keeps none for a guest, refused the person's routes (D469 §4)", async () => {
    const { heard } = await sent(sendingTo(true), true);

    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(heard).toEqual([]);
  });
});

/** Sends the remote's choice of night mode through the kept connection once it is drawn. */
function SendsNight(props: {
  readonly connection: ReceiverChoices;
  readonly sending: CastSending;
}): JSX.Element | null {
  const kept = useKeptByTheSender(props.connection, props.sending, undefined).connection;
  useEffect(() => {
    kept?.chooseSound({ kind: "soundRangeMode", mode: "night" });
  }, [kept]);
  return null;
}

describe("a cast's remote keeping a guest receiver's dynamic range (D598 §3)", () => {
  it("keeps the range as the receiving device's own, then sends it the choice to ask again by", async () => {
    const heard: Heard[] = [];
    // What the server had heard as the receiver heard the choice.
    const heardBefore: Heard[][] = [];
    const connection = {
      ...connectionNoting([]),
      chooseSound: () => {
        heardBefore.push([...heard]);
      },
    };
    mounted = await mount(
      withServices(
        <SendsNight connection={connection} sending={sendingTo(true)} />,
        servedBy({ "PUT /me/devices/2": [204, undefined] }, heard),
      ),
    );
    await settleUntil(() => heardBefore.length === 1);
    const keptForTheReceiver = {
      methodAndPath: "PUT /me/devices/2",
      body: { soundRangeMode: "night" },
    };
    expect(heard).toEqual([keptForTheReceiver]);
    expect(heardBefore).toEqual([[keptForTheReceiver]]);
  });
});
