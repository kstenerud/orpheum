// SPDX-License-Identifier: MPL-2.0

/**
 * What the tests of a transport that lost its connection share: a connection that goes when the
 * test says, a page the test hides and shows, and a transport on it whose every try reaches no
 * server. The clock is the caller's: it says how time passes (a test's fake timers).
 */

import { onWayBack } from "./rtc-connect.ts";
import { Unreached } from "./rtc-reopen.ts";
import type { ChannelLike } from "./rtc-request.ts";
import { RtcTransport, settledAfterMs, type PeerLike } from "./rtc-transport.ts";

/** A connection the transport holds, gone when the test says. */
export class LostPeer implements PeerLike {
  isClosed = false;
  private goneListener: ((why: string) => void) | undefined;

  createDataChannel(): ChannelLike {
    throw new Error("the test opens no channel");
  }

  close(): void {
    this.isClosed = true;
  }

  onGone(listener: (why: string) => void): void {
    this.goneListener = listener;
  }

  goes(why: string): void {
    this.goneListener?.(why);
  }
}

/** What a transport reads of its page: whether it is hidden, and when that changes. */
interface HidablePage {
  visibilityState: "hidden" | "visible";
  addEventListener: (type: "visibilitychange", listener: () => void) => void;
  removeEventListener: (type: "visibilitychange", listener: () => void) => void;
}

/** A page the test hides and shows, telling its visibilitychange listeners. */
export function testPage(): {
  readonly page: HidablePage;
  readonly turn: (to: "hidden" | "visible") => void;
} {
  const listeners = new Set<() => void>();
  const page: HidablePage = {
    visibilityState: "visible",
    addEventListener: (_type: "visibilitychange", listener: () => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: "visibilitychange", listener: () => void) => {
      listeners.delete(listener);
    },
  };
  return {
    page,
    turn: (to) => {
      page.visibilityState = to;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

/**
 * A transport on a page, as connectRtc makes one, whose connection goes and whose every try
 * after reaches no server, as on a phone with no network; returns when each try began.
 */
export async function lostOn(
  shown: ReturnType<typeof testPage>,
  passing: (ms: number) => Promise<unknown>,
  isNeededHidden?: () => boolean,
): Promise<{ readonly transport: RtcTransport; readonly triedAtMs: number[] }> {
  const first = new LostPeer();
  const triedAtMs: number[] = [];
  const transport = new RtcTransport(
    [first],
    {
      open: () => {
        triedAtMs.push(Date.now());
        return Promise.reject(new Unreached(new TypeError("Failed to fetch")));
      },
      size: 4,
      onOnline: onWayBack(shown.page),
      hidden: { page: shown.page, isNeededHidden },
    },
    () => Date.now(),
  );
  await passing(settledAfterMs);
  first.goes("its page went unrun for 40000 ms, longer than the core holds a silent one");
  return { transport, triedAtMs };
}
