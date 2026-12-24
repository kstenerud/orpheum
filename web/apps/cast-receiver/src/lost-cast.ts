// SPDX-License-Identifier: MPL-2.0

import { castSilentAfterMs } from "@orpheum/sdk/cast-state";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";

/**
 * The watch on the connection of the session a cast is played in (D823 §1): the core ends a cast
 * whose receiver says nothing for castSilentAfterMs (D555 §3), and a receiver whose connection is
 * lost never hears that end, so it kept its film's last frame and subtitle on the TV indefinitely (a
 * beta tester, 2026-12-24). Lost that long, the cast is taken as ended (lost); a connection back
 * within it changes nothing.
 */
export class LostCastWatch {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly lost: () => void) {}

  /** Reads the session's connection again: timed from its loss, the wait ended once it is back. */
  heard(status: TogetherSnapshot["status"]): void {
    if (status !== "reconnecting") {
      this.stop();
      return;
    }
    this.timer ??= setTimeout(() => {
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
