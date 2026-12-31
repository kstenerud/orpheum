// SPDX-License-Identifier: MPL-2.0

/**
 * The page's log entries, its failures and its notes for the log, kept in the browser's storage
 * until the core takes them, and uploaded every 30 s in one log archive (D901): a report a
 * request of its own each could be lost with its page, and many pages' reports at once cost the
 * core a request each (D901 §1, §3).
 */

import type { Api } from "./client.ts";
import type { components } from "./gen/api.ts";
import type { ClientProblem } from "./problem.ts";
import { runtimeProperty } from "./runtime-global.ts";
import type { StringStorage } from "./steps.ts";

/** One entry of a log archive: a failure or a note, with when the device met it (D901 §1). */
export type ClientLogEntry = components["schemas"]["ClientLogEntryBody"];

/** What POST /client-log-archives takes: entries, and how many the device dropped before them. */
export type ClientLogArchive = components["schemas"]["ClientLogArchiveBody"];

/** The browser storage key the waiting entries are kept under, shared by the browser's pages. */
export const entriesWaitingKey = "orpheum.log.entriesWaiting";

/** The most entries kept waiting: the oldest is dropped, and counted, past it (D901 §3). */
export const entriesWaitingMost = 200;

/** The most entries one upload carries (D901 §1). */
export const archiveEntriesMost = 50;

/** How often a page uploads while entries wait (D901 §3). */
export const uploadEveryMs = 30_000;

/**
 * The upload under way: its Idempotency-Key, how many of the oldest entries it carries and how many
 * were dropped before them, kept until the core takes it, so a resend is the same request (D244 §4).
 */
interface Batch {
  readonly key: string;
  readonly count: number;
  readonly droppedBefore: number;
}

/** What the store holds: the entries, oldest first, how many were dropped, and the upload under way. */
interface Waiting {
  entries: ClientLogEntry[];
  dropped: number;
  batch?: Batch | undefined;
}

/** Whether value is an object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Whether value is a log entry as this page stored one: its message and page, and its time. */
function isEntry(value: unknown): value is ClientLogEntry {
  return (
    isRecord(value) &&
    typeof value["message"] === "string" &&
    typeof value["page"] === "string" &&
    typeof value["metAtMs"] === "number"
  );
}

/** value as a batch, or undefined for none or one not of a batch's form. */
function batchOf(value: unknown): Batch | undefined {
  if (
    !isRecord(value) ||
    typeof value["key"] !== "string" ||
    typeof value["count"] !== "number" ||
    typeof value["droppedBefore"] !== "number"
  ) {
    return undefined;
  }
  return { key: value["key"], count: value["count"], droppedBefore: value["droppedBefore"] };
}

/** The entries waiting in storage, none where it holds nothing of their form. */
function readWaiting(storage: StringStorage): Waiting {
  let stored: unknown;
  try {
    stored = JSON.parse(storage.getItem(entriesWaitingKey) ?? "null");
  } catch {
    stored = undefined;
  }
  if (!isRecord(stored) || !Array.isArray(stored["entries"])) {
    return { entries: [], dropped: 0 };
  }
  const entries = stored["entries"].filter(isEntry);
  const dropped = typeof stored["dropped"] === "number" ? stored["dropped"] : 0;
  const batch = batchOf(stored["batch"]);
  return {
    entries,
    dropped,
    batch: batch !== undefined && batch.count <= entries.length ? batch : undefined,
  };
}

/**
 * Keeps waiting in storage, or removes the key where nothing waits. A write the storage refuses (a
 * private window, a full quota) keeps nothing: a failure to keep a failure is not reported, or one
 * would report another.
 */
function writeWaiting(storage: StringStorage, waiting: Waiting): void {
  try {
    if (waiting.entries.length === 0 && waiting.dropped === 0) {
      storage.removeItem(entriesWaitingKey);
    } else {
      storage.setItem(entriesWaitingKey, JSON.stringify(waiting));
    }
  } catch {
    // Kept nowhere.
  }
}

/**
 * Keeps problem, met at metAtMs on the device's clock, among the entries waiting in storage. Past
 * entriesWaitingMost the oldest is dropped and counted, the count going with the next upload
 * (D901 §3); an entry of the upload under way is never dropped, so its resend is the same request.
 */
export function keepLogEntry(
  storage: StringStorage,
  problem: ClientProblem,
  metAtMs: number,
): void {
  const waiting = readWaiting(storage);
  waiting.entries.push({ ...problem, metAtMs });
  const sending = waiting.batch?.count ?? 0;
  while (waiting.entries.length > entriesWaitingMost) {
    waiting.entries.splice(sending, 1);
    waiting.dropped += 1;
  }
  writeWaiting(storage, waiting);
}

/** How an upload ended: the core took it, the core refused it for good, or it did not arrive. */
export type ArchiveSent = "taken" | "refused" | "failed";

/** Sends archive to the core under idempotencyKey, and says how it ended. */
export type ArchiveSend = (
  archive: ClientLogArchive,
  idempotencyKey: string,
) => Promise<ArchiveSent>;

/**
 * The answers that refuse an upload for good: its body not of the form the core takes, or its key
 * once used for another body. Sent again it is refused again, and it would hold back every entry
 * after it; any other failure, a session not yet taken among them, is tried again.
 */
const refusedForGood = new Set([400, 409, 413, 422]);

/**
 * An upload over api, by headers (a Watch Together guest's membership; none for the api's session),
 * with the upload's Idempotency-Key.
 */
export function archiveSendOver(
  api: Api,
  headers: Readonly<Record<string, string>> = {},
): ArchiveSend {
  return async (archive, idempotencyKey) => {
    try {
      const { response } = await api.POST("/client-log-archives", {
        body: archive,
        headers: { ...headers, "Idempotency-Key": idempotencyKey },
      });
      if (response.ok) {
        return "taken";
      }
      return refusedForGood.has(response.status) ? "refused" : "failed";
    } catch {
      return "failed";
    }
  };
}

/**
 * Uploads the oldest entries waiting, at most archiveEntriesMost, by send, under a new key from
 * newKey or the key of the upload that did not arrive. Taken, they are removed; refused for good,
 * they are removed and counted as dropped; not arrived, they are kept for the next (D901 §3).
 */
export async function uploadWaiting(
  storage: StringStorage,
  send: ArchiveSend,
  newKey: () => string,
): Promise<void> {
  const waiting = readWaiting(storage);
  if (waiting.entries.length === 0) {
    return;
  }
  const batch = waiting.batch ?? {
    key: newKey(),
    count: Math.min(waiting.entries.length, archiveEntriesMost),
    droppedBefore: waiting.dropped,
  };
  if (waiting.batch === undefined) {
    writeWaiting(storage, { ...waiting, dropped: 0, batch });
  }
  const archive: ClientLogArchive = { entries: waiting.entries.slice(0, batch.count) };
  if (batch.droppedBefore > 0) {
    archive.droppedBefore = Math.min(batch.droppedBefore, droppedMost);
  }
  const sent = await send(archive, batch.key);
  if (sent === "failed") {
    return;
  }
  const after = readWaiting(storage);
  after.entries.splice(0, batch.count);
  after.batch = undefined;
  if (sent === "refused") {
    after.dropped += batch.count;
  }
  writeWaiting(storage, after);
}

/** The most dropped entries the core takes a count of. */
const droppedMost = 1_000_000;

/** The name of the lock the pages of one browser upload under, one at a time (D901 §3). */
const uploadLockName = "Orpheum's log archive upload";

/**
 * Runs upload while this page holds the browser's upload lock, so the pages of one browser upload
 * their shared entries one at a time (D901 §3), and not at all where another page holds it. A
 * browser without the Web Locks API runs it at once: an entry sent twice is better than none.
 */
async function underTheUploadLock(upload: () => Promise<void>): Promise<void> {
  const locks = runtimeProperty("navigator", "locks");
  const request = isRecord(locks) ? locks["request"] : undefined;
  if (typeof request !== "function") {
    await upload();
    return;
  }
  await Reflect.apply(request, locks, [
    uploadLockName,
    { ifAvailable: true },
    async (lock: unknown) => {
      if (lock !== null) {
        await upload();
      }
    },
  ]);
}

/** What a page uploads its waiting entries by. */
export interface LogUploader {
  /** The storage the browser's pages share the waiting entries in. */
  readonly storage: StringStorage;
  /** How the page uploads now, or undefined while it has no session or membership to upload as. */
  readonly send: () => ArchiveSend | undefined;
  /** A new Idempotency-Key, for each new upload. */
  readonly newKey: () => string;
}

/**
 * Uploads the waiting entries by uploader every uploadEveryMs while some wait and the page has a
 * way to upload, until the returned stop; a page with none holds them until one comes (D901 §3–§4).
 */
export function uploadLogEveryHalfMinute(uploader: LogUploader): () => void {
  let isUploading = false;
  const timer = setInterval(() => {
    const send = uploader.send();
    if (send === undefined || isUploading) {
      return;
    }
    isUploading = true;
    underTheUploadLock(() => uploadWaiting(uploader.storage, send, uploader.newKey))
      .catch(() => undefined)
      .finally(() => {
        isUploading = false;
      });
  }, uploadEveryMs);
  return () => {
    clearInterval(timer);
  };
}
