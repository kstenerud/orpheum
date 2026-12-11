// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { createTogetherConnection, type TogetherConnection } from "./together-connection.ts";
import { noRight, startingTuning, type TogetherSocketListeners } from "./together.ts";
import { answerUnknownKeysBy, heardUnknownKey } from "./together-unknown-key.ts";

/** A connection opened on a stand-in socket, and that socket's listeners. */
function opened(): {
  readonly connection: TogetherConnection;
  readonly server: TogetherSocketListeners;
} {
  const listeners: TogetherSocketListeners[] = [];
  const connection = createTogetherConnection({
    credential: "membership",
    openSocket: (each) => {
      listeners.push(each);
      return { send: () => undefined, close: () => undefined };
    },
    monotonicMs: () => 1000,
  });
  connection.open();
  const server = listeners[0]!;
  server.onOpen();
  return { connection, server };
}

const welcome = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 4,
  sessionId: 1,
  memberId: 7,
  deviceId: 9,
  group: { state: "paused", positionMs: 1000, rate: 1, fileId: 3 },
  roster: [{ id: 7, name: "Gran", devices: [{ id: 9, role: "video" }] }],
};

/** The core's refusal of key: a message's, the connection going on; or, isEnding, a hello's, which ends it. */
const refused = (key: string, isEnding = false): string =>
  JSON.stringify({
    type: "error",
    error: { code: "unknownKey", message: "m" },
    endsConnection: isEnding,
    key,
  });

afterEach(() => {
  answerUnknownKeysBy(undefined);
  vi.restoreAllMocks();
});

describe("a key the core refused (D670)", () => {
  it("is answered by the page, once per key, and the connection goes on", () => {
    // The keys answered are kept for the page, which the SDK's test files share in one worker: these
    // two are refused on this channel by no other file, so no file's order decides this test.
    const answered: string[] = [];
    answerUnknownKeysBy((key) => answered.push(key));
    const { connection, server } = opened();
    server.onMessage(JSON.stringify(welcome));
    server.onMessage(refused("tMonoo"));
    server.onMessage(refused("tMonoo"));
    server.onMessage(refused("ratio"));
    expect(answered).toEqual(["tMonoo", "ratio"]);
    expect(connection.snapshot()).toMatchObject({
      status: "connected",
      lastRejectionCode: "unknownKey",
    });
    connection.close();
  });

  it("in a hello ends the connection for the key, apart from another version, the key answered once (D672 §1)", () => {
    const answered: string[] = [];
    answerUnknownKeysBy((key) => answered.push(key));
    const { connection, server } = opened();
    server.onMessage(refused("canSetRat", true));
    expect(connection.snapshot()).toMatchObject({ status: "ended", endReason: "unknownKey" });
    expect(answered).toEqual(["canSetRat"]);
  });

  it("is reported as this client's bug where the page says nothing of it, as the Cast receiver's", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    heardUnknownKey("addedLater");
    expect(String(logged.mock.calls[0]?.[1])).toMatch(/"addedLater".*a bug in this client/u);
  });
});
