// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { LiveProvider } from "./live.tsx";
import { useLocalDevices } from "./my-playing.ts";
import { useLive } from "./page-live.ts";
import type { HandedFirstRead } from "./services.ts";
import {
  mount,
  servedBy,
  settleAnswers,
  settleUntil,
  type Answer,
  type Heard,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";

/** What the page knows this device sends, as a child of the provider. */
function Sending(): string {
  const { sending, isSendingKnown } = useLive();
  if (!isSendingKnown) {
    return "not known";
  }
  return sending === undefined ? "sends nothing" : `sends cast ${String(sending.castId)}`;
}

/** A first read whose part of what plays elsewhere says this device sends cast 5. */
function sendingCastFive(): HandedFirstRead {
  return {
    me: () => undefined,
    handOnce: () => undefined,
    tookTheSessions: () => false,
    takeSending: () => ({
      sending: {
        castId: 5,
        receiverDeviceId: 2,
        receiverName: "TV",
        fileId: 7,
        itemName: "",
        durationMs: 0,
        isAccepted: true,
        isGuestReceiver: false,
      },
    }),
  };
}

describe("the page's live connection at a page's start (D723 §6)", () => {
  it("knows the cast this device sends from the first read before its socket says it", async () => {
    const sockets = liveAndSession();
    const mounted = await mount(
      withServices(
        <LiveProvider>
          <Sending />
        </LiveProvider>,
        {
          ...servedBy({}, [], "token"),
          openTogetherSocket: sockets.openSocket,
          firstRead: sendingCastFive(),
        },
      ),
    );
    // The socket is not yet accepted: what the page knows is the first read's alone.
    expect(mounted.container.textContent).toBe("sends cast 5");
    mounted.unmount();
  });
});

/** The names of the person's devices this one lists, as a child of the provider. */
function ListedNames(): string {
  const [listed] = useLocalDevices();
  return listed.state === "loaded" ? listed.value.map((each) => each.name).join() : "";
}

/** The server's answer listing a device of each name, the first this one. */
function listedAs(...names: string[]): Answer {
  return [
    200,
    {
      devices: names.map((name, index) => ({
        deviceId: index + 1,
        name,
        kind: "orpheum",
        isThisDevice: index === 0,
        lastSeenAtMs: 1,
        canCastTo: index > 0,
      })),
    },
  ];
}

describe("the person's devices this one lists (D875 §7 item 1)", () => {
  it.each([
    ["a device comes in front", { type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1, 2] }],
    ["one connects", { type: "devices", deviceIds: [1, 2, 3], inFrontDeviceIds: [1] }],
    ["the server says what they play changed", { type: "playing" }],
  ] as const)("are read again as %s", async (_, said) => {
    const sockets = liveAndSession();
    const heard: Heard[] = [];
    const answers = { "GET /me/local-devices": listedAs("Pixel", "Attic TV") };
    const mounted = await mount(
      withServices(
        <LiveProvider>
          <ListedNames />
        </LiveProvider>,
        { ...servedBy(answers, heard, "token"), openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1] });
    await settleAnswers();
    const readsBefore = heard.length;
    await sockets.live.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1] });
    await settleAnswers();
    expect(heard).toHaveLength(readsBefore);
    await sockets.live.say(said);
    await settleUntil(() => heard.length === readsBefore + 1);
    expect(mounted.container.textContent).toBe("Pixel,Attic TV");
    mounted.unmount();
  });
});
