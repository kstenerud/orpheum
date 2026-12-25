// SPDX-License-Identifier: MPL-2.0

import { noteForTheLog } from "@orpheum/sdk/problem";

import type { SenderSeen } from "./caf.ts";
import type { GuestAnswer } from "./guest.ts";

/**
 * What the receiver saw of its senders as it answered one, for the core's log: how many senders CAF
 * says are connected and a mark of each, and their last comings and goings with the time of each. A
 * Mac's page heard no ready though the receiver signed in for its grant at once (VQ482), and nothing
 * said whether the receiver's answer had a sender to go to.
 */

/** How many of the senders' comings and goings an answer's note holds: the last. */
export const senderEventsKept = 6;

/** How many of a sender's id's last characters its mark keeps: enough to tell two apart. */
const senderIdShown = 6;

/** The kind of device a user agent names, as a sender's mark says it: never the whole agent. */
function platformOf(userAgent: string): string {
  const platforms: readonly (readonly [RegExp, string])[] = [
    [/Android/u, "Android"],
    [/iPhone|iPad/u, "iOS"],
    [/Macintosh|Mac OS X/u, "Mac"],
    [/Windows/u, "Windows"],
    [/CrOS/u, "ChromeOS"],
    [/Linux/u, "Linux"],
  ];
  return platforms.find(([pattern]) => pattern.test(userAgent))?.[1] ?? "other";
}

/** A short mark of sender: its id's last characters and the kind of device it is on. */
export function senderMark(sender: SenderSeen): string {
  return `${sender.id.slice(-senderIdShown)} (${platformOf(sender.userAgent)})`;
}

/** The time of day of now, in UTC to the millisecond, as the core's log says its own. */
function clockOf(now: Date): string {
  return now.toISOString().slice(11, 24);
}

/** The receiver's senders as it answers them: their comings and goings, and those connected. */
export class SenderNotes {
  private readonly events: string[] = [];

  constructor(
    /** The senders CAF says are connected now (Receiver's senders). */
    private readonly connected: () => readonly SenderSeen[],
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Keeps a sender's coming or going as CAF says it (what: its event's type), with its time. */
  heard(what: string, sender: SenderSeen | undefined): void {
    const who = sender === undefined ? "" : ` ${senderMark(sender)}`;
    this.events.push(`${clockOf(this.now())} ${what}${who}`);
    if (this.events.length > senderEventsKept) {
      this.events.shift();
    }
  }

  /**
   * Notes for the core's log (noteForTheLog), at the info level, kept as long as a failure (D851 §4),
   * the receiver answering said to every sender: how many CAF says are connected and which, and their
   * last comings and goings. Answers the line.
   */
  answered(said: GuestAnswer): string {
    let senders: readonly SenderSeen[];
    try {
      senders = this.connected();
    } catch {
      senders = [];
    }
    const code = said.type === "failed" && said.code !== undefined ? ` (${said.code})` : "";
    const marks = senders.map((sender) => senderMark(sender)).join(", ");
    const line =
      `the receiver answered ${said.type}${code} at ${clockOf(this.now())} to every sender: ` +
      `${String(senders.length)} connected (${marks === "" ? "none" : marks}); ` +
      `senders' comings and goings: ${this.events.length === 0 ? "none heard" : this.events.join("; ")}`;
    noteForTheLog(line, "info");
    return line;
  }
}
