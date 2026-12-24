// SPDX-License-Identifier: MPL-2.0

import { castSilentAfterMs } from "@orpheum/sdk/cast-state";
import type { OpenTogetherSocket } from "@orpheum/sdk/together";

/**
 * The watch on the connection of the session a cast is played in (D823 §1): the core ends a cast
 * whose receiver has said nothing for castSilentAfterMs (D555 §3), and a receiver whose connection is
 * lost never hears that end, so it kept its film's last frame and subtitle on the TV indefinitely (a
 * beta tester, 2026-12-24). Nothing heard from the core that long, the cast is taken as ended (lost),
 * timed from the last message heard on the session's connection, not from when its pings notice the
 * drop (dropped only after two pings unanswered, some 30 s on): the core counts its 20 s from the
 * receiver's last word, which a connection gone silent stopped carrying about when it stopped
 * bringing the core's. Each message heard within it starts the span again; a connection back is
 * heard by its welcome.
 */
export class LostCastWatch {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly lost: () => void) {}

  /** A message heard on the session's connection: the span is timed again from now. */
  heard(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.lost();
    }, castSilentAfterMs);
  }

  /** Ends the wait: the session is left, or another is connected. */
  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}

/** openSocket's sockets, each calling heard on every message it brings, before its listener. */
export function hearingEachMessage(
  openSocket: OpenTogetherSocket,
  heard: () => void,
): OpenTogetherSocket {
  return (listeners) =>
    openSocket({
      ...listeners,
      onMessage: (text) => {
        heard();
        listeners.onMessage(text);
      },
    });
}
