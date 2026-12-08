// SPDX-License-Identifier: MPL-2.0

import { runtimeUserAgent } from "./runtime-global.ts";
import { apiPrefix } from "./client.ts";
import type { ChannelLike } from "./rtc-request.ts";
import type { OpenTogetherSocket } from "./together.ts";

/** The close code of a channel that ended without the core saying why: a WebSocket's "abnormal". */
const closedAbnormally = 1006;

/** The close code of an upgrade the core refused: a WebSocket's "internal error". */
const refusedUpgrade = 1011;

/**
 * The request that asks to become a WebSocket. Declaring no body, it is whole at its head where its
 * empty end never leaves the browser, as Chrome before 92's (rtc-request.ts). It carries the
 * browser's user agent, as a WebSocket's request over HTTP does: without it a device away from home
 * connected with userAgent="", and a guest whose voice went unheard could not be told an iPhone from
 * a laptop (production, 2026-11-30).
 */
function upgradeHeadOf(userAgent: string): {
  readonly method: string;
  readonly path: string;
  readonly headers: Record<string, string[]>;
} {
  return {
    method: "GET",
    path: `${apiPrefix}/socket`,
    headers: {
      upgrade: ["websocket"],
      "content-length": ["0"],
      ...(userAgent === "" ? {} : { "user-agent": [userAgent] }),
    },
  };
}

/**
 * The session WebSocket over a WebRTC data channel (D273 §8, plans/webrtc-transport.md W3): a request
 * asking to become a WebSocket, then each text message either way one message, and the core's binary
 * message its close (rtcapi.CloseMessage). openChannel opens the channel: RtcTransport.openChannel.
 */
export function rtcTogetherSocket(
  openChannel: () => ChannelLike,
  userAgent: string = runtimeUserAgent(),
): OpenTogetherSocket {
  return (listeners) => {
    let channel: ChannelLike;
    try {
      channel = openChannel();
    } catch {
      return droppedAtOnce(listeners);
    }
    let isOpen = false;
    let isClosed = false;
    const closeWith = (code: number, reason?: string): void => {
      if (isClosed) {
        return;
      }
      isClosed = true;
      listeners.onClose(code, reason);
      channel.close();
    };
    channel.listen({
      open: () => {
        channel.send(JSON.stringify(upgradeHeadOf(userAgent)));
        channel.send(new ArrayBuffer(0));
      },
      message: (data) => {
        if (typeof data !== "string") {
          const close = closeOf(data);
          closeWith(close.code, close.reason);
        } else if (isOpen) {
          listeners.onMessage(data);
        } else if (statusOf(data) === 101) {
          isOpen = true;
          listeners.onOpen();
        } else {
          closeWith(refusedUpgrade);
        }
      },
      close: () => {
        closeWith(closedAbnormally);
      },
      error: () => {
        closeWith(closedAbnormally);
      },
    });
    return {
      send: (text) => {
        if (isOpen && !isClosed) {
          channel.send(text);
        }
      },
      close: () => {
        isClosed = true;
        channel.close();
      },
    };
  };
}

/**
 * A socket that closes as one that dropped, after its caller has it: no connection to the core is
 * up yet, as for the moment after a network's loss while the transport opens their replacements,
 * and the connection tries again after its wait. Thrown, it ended a guest's tries for good (the
 * browser tier under load, 2026-10-18).
 */
function droppedAtOnce(
  listeners: Parameters<OpenTogetherSocket>[0],
): ReturnType<OpenTogetherSocket> {
  let isClosed = false;
  queueMicrotask(() => {
    if (!isClosed) {
      listeners.onClose(closedAbnormally);
    }
  });
  return {
    send: () => undefined,
    close: () => {
      isClosed = true;
    },
  };
}

/** The status of a response head, or undefined for one that is not. */
function statusOf(text: string): number | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" &&
      parsed !== null &&
      "status" in parsed &&
      typeof parsed.status === "number"
      ? parsed.status
      : undefined;
  } catch {
    return undefined;
  }
}

/** The close code and reason the core's close message names, else those of an abnormal close. */
function closeOf(data: ArrayBuffer): { readonly code: number; readonly reason?: string } {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(data));
    if (typeof parsed !== "object" || parsed === null || !("close" in parsed)) {
      return { code: closedAbnormally };
    }
    const code = typeof parsed.close === "number" ? parsed.close : closedAbnormally;
    return "reason" in parsed && typeof parsed.reason === "string"
      ? { code, reason: parsed.reason }
      : { code };
  } catch {
    return { code: closedAbnormally };
  }
}
