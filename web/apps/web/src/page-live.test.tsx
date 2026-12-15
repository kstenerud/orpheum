// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { LiveProvider } from "./live.tsx";
import { useLive } from "./page-live.ts";
import type { HandedFirstRead } from "./services.ts";
import { mount, servedBy } from "./test-dom.tsx";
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
