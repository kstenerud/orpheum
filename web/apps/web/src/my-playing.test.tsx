// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { OwnSession } from "@orpheum/sdk/live-messages";
import { act, useEffect, useState, type JSX } from "react";
import { afterEach, expect, it } from "vitest";

import {
  adoptOwnSession,
  loseOwnSession,
  playingOf,
  useLocalDevices,
  useOwnSessionTaken,
  useReadsMyPlayingAgainAsItChanges,
  type LocalDevice,
} from "./my-playing.ts";
import {
  mount,
  servedBy,
  settleAnswers,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const handed: OwnSession = { sessionId: 4, membershipCredential: "handed" };

function Led(props: { readonly handed: OwnSession | undefined }): JSX.Element {
  const own = useOwnSessionTaken(props.handed);
  return <output>{own === undefined ? "none" : own.membershipCredential}</output>;
}

function led(): string | null | undefined {
  return mounted?.container.querySelector("output")?.textContent;
}

it("leads the own session taken over here in place of the one handed, and none once taken away (D872 §3, §5)", async () => {
  mounted = await mount(<Led handed={handed} />);
  expect(led()).toBe("handed");
  act(() => {
    adoptOwnSession({ sessionId: 12, membershipCredential: "taken" });
  });
  expect(led()).toBe("taken");
  act(() => {
    loseOwnSession(12);
  });
  expect(led()).toBe("handed");
  act(() => {
    loseOwnSession(4);
  });
  expect(led()).toBe("none");
});

const film = {
  sessionId: 3,
  fileId: 5,
  itemId: 7,
  filmName: "Film 5",
  durationMs: 5_760_000,
  positionMs: 60_000,
  isPlaying: true,
  isSeat: false,
};

function deviceOf(deviceId: number, name: string): LocalDevice {
  return { deviceId, name, kind: "orpheum", isThisDevice: false, lastSeenAtMs: 1, canCastTo: true };
}

it("names as shown each device's film, the cast it sends and the one this device sends (D875 §5)", () => {
  const here = { ...deviceOf(1, "Pixel"), isThisDevice: true, canCastTo: false };
  const tv = {
    ...deviceOf(2, "Attic TV"),
    nameNumber: 2,
    film,
    sender: { deviceId: 1, name: "Pixel", castId: 9 },
  };
  const mac = {
    ...deviceOf(3, "Mac"),
    film: { ...film, fileId: 6 },
    receiver: { kind: "googleCast" as const, name: "Chromecast", castId: 21, canFollow: true },
  };
  expect(
    playingOf([here, tv, mac]).map(({ deviceName, shown }) => ({ deviceName, shown })),
  ).toEqual([
    { deviceName: "Attic TV (2)", shown: { fileId: 5, myCastId: 9 } },
    { deviceName: "Mac", shown: { fileId: 6, castId: 21, myCastId: 9 } },
  ]);
});

let changeTo: (changes: string) => void = () => undefined;

function Listed(): JSX.Element {
  const [changes, setChanges] = useState("first");
  useEffect(() => {
    changeTo = setChanges;
  }, []);
  useReadsMyPlayingAgainAsItChanges(changes);
  const [listed] = useLocalDevices();
  return (
    <output>{listed.state === "loaded" ? listed.value.map((each) => each.name).join() : ""}</output>
  );
}

it("reads the devices again as what they are made of changes, and only then (D875 §7 item 1)", async () => {
  const heard: Heard[] = [];
  const answers = {
    "GET /me/local-devices": [
      [200, { devices: [deviceOf(2, "Attic TV")] }],
      [200, { devices: [deviceOf(2, "Attic TV"), deviceOf(3, "Mac")] }],
    ],
  } as const;
  mounted = await mount(withServices(<Listed />, servedBy(answers, heard)));
  expect(led()).toBe("Attic TV");
  act(() => {
    changeTo("first");
  });
  await settleAnswers();
  expect(heard).toHaveLength(1);
  act(() => {
    changeTo("a device came in front");
  });
  await settleUntil(() => led() === "Attic TV,Mac");
  expect(heard).toHaveLength(2);
});
