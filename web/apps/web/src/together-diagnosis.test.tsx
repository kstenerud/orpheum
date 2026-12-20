// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { readFileSync } from "node:fs";
import path from "node:path";

import type { PlayerNote } from "@orpheum/sdk/together-notes";
import {
  playerBufferedFirstEvent,
  playerMovedItselfEvent,
} from "@orpheum/sdk/together-player-events";
import { useRef, type JSX } from "react";
import { describe, expect, it } from "vitest";

import {
  diagnoseAtMostEveryMs,
  noteSized,
  noteTextMost,
  useDiagnosisNotes,
} from "./together-diagnosis.ts";
import { fire, mount } from "./test-dom.tsx";

/** The server's bounds, internal/core/together/testdata/text-bounds.json, as its own test reads them. */
interface TextBounds {
  readonly letters: readonly string[];
  readonly diagnosisTextMost: number;
}

const bounds = JSON.parse(
  readFileSync(
    path.join(import.meta.dirname, "../../../../internal/core/together/testdata/text-bounds.json"),
    "utf8",
  ),
) as TextBounds;

describe("a following player's diagnosis", () => {
  it("is noted when the player moves itself, at most once in a while", async () => {
    const notes: PlayerNote[] = [];
    let nowMs = 0;
    const connection = {
      note: (note: PlayerNote) => {
        notes.push(note);
      },
    };
    function Watched(): JSX.Element {
      const videoRef = useRef<HTMLVideoElement>(null);
      useDiagnosisNotes(videoRef, connection, () => nowMs);
      // eslint-disable-next-line jsx-a11y-x/media-has-caption -- a test's video, never played
      return <video ref={videoRef} />;
    }
    const mounted = await mount(<Watched />);
    const video = mounted.container.querySelector("video");
    await fire(video, new Event(playerMovedItselfEvent));
    nowMs += diagnoseAtMostEveryMs / 2;
    await fire(video, new Event(playerMovedItselfEvent)); // too soon: not said again
    expect(notes).toEqual([
      {
        kind: "diagnosis",
        why: "movedItself",
        positionMs: 0,
        readyState: 0,
        videoBuffered: "",
        audioBuffered: "",
        lastError: "",
        mapping: "",
        mediaSourceState: "",
      },
    ]);
    nowMs += diagnoseAtMostEveryMs;
    await fire(video, new Event(playerMovedItselfEvent));
    expect(notes).toHaveLength(2);
    // Each playlist's first chunk is said however soon after another (the sync review, 2026-10-08).
    await fire(video, new CustomEvent(playerBufferedFirstEvent, { detail: "main" }));
    await fire(video, new CustomEvent(playerBufferedFirstEvent, { detail: "audio" }));
    expect(
      notes.slice(2).map((note) => (note.kind === "diagnosis" ? note.why : note.kind)),
    ).toEqual(["bufferedFirst", "bufferedFirst"]);
    // A first chunk's note does not silence a move right after it (the M4 closing audit).
    nowMs += diagnoseAtMostEveryMs;
    await fire(video, new CustomEvent(playerBufferedFirstEvent, { detail: "main" }));
    await fire(video, new Event(playerMovedItselfEvent));
    expect(notes.at(-1)).toMatchObject({ kind: "diagnosis", why: "movedItself" });
    mounted.unmount();
  });

  it("cuts each text to what the server takes, keeping the latest ranges (the M4 closing audit)", () => {
    const ranges = Array.from(
      { length: 60 },
      (_, index) => `${String(index * 10)}.00-${String(index * 10 + 5)}.00`,
    );
    const sized = noteSized({
      videoBuffered: ranges.join(" "),
      audioBuffered: "",
      lastError: "x".repeat(400),
      mapping: "",
      mediaSourceState: "streaming",
    });
    expect(sized.videoBuffered.length).toBeLessThanOrEqual(noteTextMost);
    expect(sized.videoBuffered.endsWith("590.00-595.00")).toBe(true);
    expect(sized.lastError).toHaveLength(noteTextMost);
    expect(sized.mediaSourceState).toBe("streaming");
  });

  it("cuts by characters to the server's bound, by the file both read, never inside one", () => {
    expect(noteTextMost).toBe(bounds.diagnosisTextMost);
    expect(bounds.letters.length).toBeGreaterThan(0);
    for (const letter of bounds.letters) {
      const past = letter.repeat(noteTextMost + 1);
      const sized = noteSized({
        videoBuffered: past,
        audioBuffered: past,
        lastError: past,
        mapping: past,
        mediaSourceState: "",
      });
      const kept = letter.repeat(noteTextMost);
      expect(sized, letter).toEqual({
        videoBuffered: kept,
        audioBuffered: kept,
        lastError: kept,
        mapping: kept,
        mediaSourceState: "",
      });
    }
  });
});
