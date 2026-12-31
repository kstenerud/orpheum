// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  archiveEntriesMost,
  entriesWaitingKey,
  entriesWaitingMost,
  keepLogEntry,
  uploadEveryMs,
  uploadLogEveryHalfMinute,
  type ArchiveSend,
  type ArchiveSent,
  type ClientLogArchive,
} from "./log-archive.ts";
import type { StringStorage } from "./steps.ts";

/** A storage of strings in memory, as a browser's localStorage holds them. */
function memoryStorage(): StringStorage & { readonly held: Map<string, string> } {
  const held = new Map<string, string>();
  return {
    held,
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => {
      held.set(key, value);
    },
    removeItem: (key) => {
      held.delete(key);
    },
  };
}

/** An upload by send that records each archive and key, ending each as answers says, "taken" past it. */
function recordingSend(...answers: ArchiveSent[]): {
  send: ArchiveSend;
  sent: { archive: ClientLogArchive; key: string; body: string }[];
} {
  const sent: { archive: ClientLogArchive; key: string; body: string }[] = [];
  const send: ArchiveSend = (archive, key) => {
    sent.push({ archive, key, body: JSON.stringify(archive) });
    return Promise.resolve(answers.shift() ?? "taken");
  };
  return { send, sent };
}

/** Keeps count entries, each met at its index, its message naming it. */
function keepEntries(storage: StringStorage, count: number, from = 0): void {
  for (let index = from; index < from + count; index += 1) {
    keepLogEntry(storage, { message: `entry ${String(index)}`, page: "/" }, index);
  }
}

/** The messages of the entries waiting in storage. */
function waitingMessages(storage: StringStorage): string[] {
  const stored: unknown = JSON.parse(storage.getItem(entriesWaitingKey) ?? '{"entries":[]}');
  const entries: unknown = Reflect.get(Object(stored), "entries");
  return Array.isArray(entries)
    ? entries.map((entry) => String(Reflect.get(Object(entry), "message")))
    : [];
}

/** Keys made one after another: key 1, key 2... */
function countingKeys(): () => string {
  let made = 0;
  return () => {
    made += 1;
    return `key ${String(made)}`;
  };
}

describe("the page's log entries waiting for the core (D901 §3)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("are kept at most entriesWaitingMost, the oldest dropped and counted, the count going with the next upload", async () => {
    const storage = memoryStorage();
    keepEntries(storage, entriesWaitingMost + 3);
    expect(waitingMessages(storage)).toHaveLength(entriesWaitingMost);
    expect(waitingMessages(storage)[0]).toBe("entry 3");
    const { send, sent } = recordingSend();
    const stop = uploadLogEveryHalfMinute({ storage, send: () => send, newKey: countingKeys() });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    stop();
    expect(sent[0]?.archive.droppedBefore).toBe(3);
    expect(sent[0]?.archive.entries).toHaveLength(archiveEntriesMost);
    expect(sent[0]?.archive.entries?.[0]).toEqual({ message: "entry 3", page: "/", metAtMs: 3 });
  });

  it("are uploaded every 30 s, at most archiveEntriesMost an upload, each taken removed", async () => {
    const storage = memoryStorage();
    keepEntries(storage, archiveEntriesMost + 1);
    const { send, sent } = recordingSend();
    const stop = uploadLogEveryHalfMinute({ storage, send: () => send, newKey: countingKeys() });
    await vi.advanceTimersByTimeAsync(uploadEveryMs - 1);
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent.map(({ archive, key }) => [archive.entries?.length, key])).toEqual([
      [archiveEntriesMost, "key 1"],
    ]);
    expect(waitingMessages(storage)).toEqual([`entry ${String(archiveEntriesMost)}`]);
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(sent.map(({ key }) => key)).toEqual(["key 1", "key 2"]);
    expect(storage.held.has(entriesWaitingKey)).toBe(false);
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    stop();
    expect(sent).toHaveLength(2);
  });

  it("are kept when an upload does not arrive, and sent again as the same request under the same key", async () => {
    const storage = memoryStorage();
    keepEntries(storage, 2);
    const { send, sent } = recordingSend("failed");
    const stop = uploadLogEveryHalfMinute({ storage, send: () => send, newKey: countingKeys() });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(waitingMessages(storage)).toEqual(["entry 0", "entry 1"]);
    keepEntries(storage, 1, 2);
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(sent).toHaveLength(2);
    expect(sent[1]?.key).toBe(sent[0]?.key);
    expect(sent[1]?.body).toBe(sent[0]?.body);
    expect(waitingMessages(storage)).toEqual(["entry 2"]);
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    stop();
    expect(sent[2]?.key).toBe("key 2");
  });

  it("of an upload not yet taken are never dropped as the store fills, so its resend is the same", async () => {
    const storage = memoryStorage();
    keepEntries(storage, 2);
    const { send, sent } = recordingSend("failed");
    const stop = uploadLogEveryHalfMinute({ storage, send: () => send, newKey: countingKeys() });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    keepEntries(storage, entriesWaitingMost, 2);
    expect(waitingMessages(storage).slice(0, 3)).toEqual(["entry 0", "entry 1", "entry 4"]);
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(sent[1]?.body).toBe(sent[0]?.body);
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    stop();
    expect(sent[2]?.archive.droppedBefore).toBe(2);
  });

  it("refused for good are removed and counted as dropped, so they hold back none after them", async () => {
    const storage = memoryStorage();
    keepEntries(storage, 2);
    const { send, sent } = recordingSend("refused");
    const stop = uploadLogEveryHalfMinute({ storage, send: () => send, newKey: countingKeys() });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    keepEntries(storage, 1, 2);
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    stop();
    expect(sent[1]?.archive).toEqual({
      entries: [{ message: "entry 2", page: "/", metAtMs: 2 }],
      droppedBefore: 2,
    });
  });

  it("wait while the page has no way to upload, and go once it has one (D901 §4)", async () => {
    const storage = memoryStorage();
    keepEntries(storage, 1);
    const { send, sent } = recordingSend();
    let way: ArchiveSend | undefined = undefined;
    const stop = uploadLogEveryHalfMinute({ storage, send: () => way, newKey: countingKeys() });
    await vi.advanceTimersByTimeAsync(uploadEveryMs * 3);
    expect(sent).toHaveLength(0);
    way = send;
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    stop();
    expect(sent).toHaveLength(1);
  });

  it("are uploaded by one page of the browser at a time, under the browser's lock", async () => {
    const storage = memoryStorage();
    keepEntries(storage, 1);
    const { send, sent } = recordingSend();
    let isHeldElsewhere = true;
    const request = vi.fn(
      (_name: string, _options: unknown, run: (lock: unknown) => Promise<void>) =>
        run(isHeldElsewhere ? null : {}),
    );
    vi.stubGlobal("navigator", { locks: { request } });
    const stop = uploadLogEveryHalfMinute({ storage, send: () => send, newKey: countingKeys() });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(sent).toHaveLength(0);
    expect(request).toHaveBeenCalledWith(
      expect.any(String),
      { ifAvailable: true },
      expect.any(Function),
    );
    isHeldElsewhere = false;
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    stop();
    expect(sent).toHaveLength(1);
  });
});
