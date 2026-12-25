// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { OpenTogetherSocket } from "@orpheum/sdk/together";
import { afterEach, describe, expect, it, vi } from "vitest";

import { castAsGuest, type StopsCast } from "./guest.ts";

const reach = {
  clientApi: "https://discovery.example/client/v1",
  coreId: "k7xq2",
  fingerprint: "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw",
  clientOrigin: "https://client.example",
  locator: "the-senders-locator",
};

/** The core's welcome on the live connection: the person's devices connected, the guest's among them. */
const welcomeText = JSON.stringify({
  type: "devices",
  deviceIds: [2, 9],
  inFrontDeviceIds: [2],
  receivingDeviceIds: [9],
});

/** Cast 1 handed on the live connection, as the core sends it. */
const receiveCast1 = JSON.stringify({
  type: "receive",
  receive: {
    castId: 1,
    membershipCredential: "cast-1",
    fileId: 7,
    itemName: "film 7",
    fromDeviceId: 2,
    fromDeviceName: "Chrome on Mac",
  },
});

/** A video element that plays nothing. */
const video = {
  addEventListener: () => undefined,
  currentTime: 0,
  paused: true,
  seeking: false,
  readyState: 0,
} as unknown as HTMLVideoElement;

/**
 * A receiver that took cast 1 under a grant as device 9, through a core whose answer to the cast's
 * end is held until the test lets it go; what it asked the core, in order, and whether its way to the
 * core is closed.
 */
async function takingCast1(): Promise<{
  readonly stop: StopsCast;
  readonly asked: string[];
  readonly answerTheEnd: () => void;
  readonly isClosed: () => boolean;
}> {
  const asked: string[] = [];
  const sockets: Parameters<OpenTogetherSocket>[0][] = [];
  let answerTheEnd: () => void = () => undefined;
  let isClosed = false;
  const fetch = async (request: Request): Promise<Response> => {
    const path = new URL(request.url).pathname;
    asked.push(`${request.method} ${path} ${await request.text()}`);
    if (path.endsWith("/guest-receivers")) {
      const session = { token: "the-guests-token", locator: "the-guests-locator", deviceId: 9 };
      return Response.json(session, { status: 201 });
    }
    if (path.endsWith("/end")) {
      await new Promise<void>((resolve) => {
        answerTheEnd = resolve;
      });
      return Response.json({ positionMs: 0, isPlaying: false });
    }
    return new Response("{}", { status: 503 }); // no film starts: what is tested is the cast
  };
  const stop = await castAsGuest(
    { grant: "a guest grant", reach, showsLog: false },
    {
      reach: () =>
        Promise.resolve({
          fetch,
          openSocket: (listeners) => {
            sockets.push(listeners);
            return { send: () => undefined, close: () => undefined };
          },
          close: () => {
            isClosed = true;
          },
        }),
      video,
      note: () => undefined,
      answer: () => undefined,
      goHome: () => undefined,
      // The end's wait is never given up in this test: the core's answer is what closes.
      waitMs: () => new Promise(() => undefined),
    },
  );
  sockets[0]?.onOpen();
  sockets[0]?.onMessage(welcomeText);
  sockets[0]?.onMessage(receiveCast1);
  await vi.waitFor(() => {
    expect(asked).toContain("POST /api/v1/me/casts/1/accept ");
  });
  if (stop === undefined) {
    throw new Error("the receiver could not take the cast");
  }
  return {
    stop,
    asked,
    answerTheEnd: () => {
      answerTheEnd();
    },
    isClosed: () => isClosed,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a receiver taking another sender's cast in place of the one it takes (D804)", () => {
  // Staging, 2026-12-23: the Mac took the TV from the phone, whose cast the core ended only after the
  // TV's 20 s of silence, receiverGone.
  it("ends the cast it leaves at the core at once, receiverTakenByAnother, and closes its way there only once that is answered", async () => {
    const receiver = await takingCast1();
    void receiver.stop("takenByAnother");
    await vi.waitFor(() => {
      expect(receiver.asked).toContain(
        'POST /api/v1/me/casts/1/end {"reason":"receiverTakenByAnother"}',
      );
    });
    expect(receiver.isClosed()).toBe(false);
    receiver.answerTheEnd();
    await vi.waitFor(() => {
      expect(receiver.isClosed()).toBe(true);
    });
  });

  it("stopped by the Cast platform's Stop, ends the cast at the core as stopped, answering once that is answered (D851 §2)", async () => {
    const receiver = await takingCast1();
    let isAnswered = false;
    void receiver.stop("stopped").then(() => {
      isAnswered = true;
    });
    await vi.waitFor(() => {
      expect(receiver.asked).toContain('POST /api/v1/me/casts/1/end {"reason":"stopped"}');
    });
    expect(isAnswered).toBe(false);
    receiver.answerTheEnd();
    await vi.waitFor(() => {
      expect(isAnswered).toBe(true);
    });
    expect(receiver.isClosed()).toBe(true);
  });

  it("stopped for any other cause, ends nothing at the core and closes at once", async () => {
    const receiver = await takingCast1();
    void receiver.stop();
    expect(receiver.isClosed()).toBe(true);
    await Promise.resolve();
    expect(receiver.asked.filter((each) => each.includes("/end"))).toEqual([]);
  });
});
