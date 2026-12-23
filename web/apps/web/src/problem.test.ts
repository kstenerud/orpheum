// SPDX-License-Identifier: MPL-2.0

import { DiscoveryUnanswered } from "@orpheum/sdk/discovery";
import { RtcUnconnected } from "@orpheum/sdk/rtc-connect";
import { Unreached } from "@orpheum/sdk/rtc-reopen";
import { ChannelClosedError, SilentRequestError } from "@orpheum/sdk/rtc-request";
import { describe, expect, it } from "vitest";

import { i18n } from "./i18n.ts";
import {
  ApiProblem,
  fieldProblemText,
  problemText,
  providerProblemText,
  unavailableText,
} from "./problem.ts";

const t = i18n.t.bind(i18n);

/** An invalid_request refusal with a problem at each location. */
function refusedAt(...locations: string[]): ApiProblem {
  return new ApiProblem({
    code: "invalidRequest",
    message: "validation failed",
    detail: {
      problems: locations.map((location) => ({ location, message: "expected array length >= 1" })),
    },
  });
}

const fields = { "body.name": "Name", "body.rootPaths": "Folders this library reads" };

describe("problemText", () => {
  it("tells a WebRTC request its connection left unanswered as the server not reached, never as a failure the app does not expect (2026-11-14)", () => {
    const unreachable = problemText(t, new TypeError("Failed to fetch"));
    expect(problemText(t, new ChannelClosedError("/api/v1/items/8", "closed"))).toBe(unreachable);
    expect(problemText(t, new SilentRequestError("/api/v1/home"))).toBe(unreachable);
    expect(problemText(t, new Error("something else"))).toBe(t("problem.unknown"));
  });

  it("tells every failure the one verdict reads as the path's loss as the server not reached (D805)", () => {
    const unreachable = problemText(t, new TypeError("Failed to fetch"));
    expect(
      problemText(t, new RtcUnconnected({ ice: "failed", connection: "failed" }, "failed")),
    ).toBe(unreachable);
    expect(problemText(t, new Unreached(new TypeError("Failed to fetch")))).toBe(unreachable);
    expect(problemText(t, new DiscoveryUnanswered())).toBe(unreachable);
    expect(problemText(t, new DOMException("timed out", "TimeoutError"))).toBe(unreachable);
  });
});

describe("fieldProblemText", () => {
  it("names the field the server refused in the form's own words (D188 §1)", () => {
    expect(fieldProblemText(t, refusedAt("body.rootPaths"), { fields })).toBe(
      "The server did not accept what was entered in Folders this library reads. Correct what is there and try again.",
    );
  });

  it("names each refused field once, a list's items under the list's label", () => {
    expect(
      fieldProblemText(t, refusedAt("body.name", "body.rootPaths[0]", "body.rootPaths[1]"), {
        fields,
      }),
    ).toBe(
      "The server did not accept what was entered in Name and Folders this library reads. Correct what is there and try again.",
    );
  });

  it("never shows the server's message", () => {
    expect(fieldProblemText(t, refusedAt("body.rootPaths"), { fields })).not.toContain("expected");
  });

  it("falls back to the general words when a problem is not somewhere the form labels", () => {
    const general = problemText(t, refusedAt("body.name"));
    expect(fieldProblemText(t, refusedAt("body.name", "body.kind"), { fields })).toBe(general);
    expect(fieldProblemText(t, refusedAt("body"), { fields })).toBe(general);
    expect(fieldProblemText(t, refusedAt(), { fields })).toBe(general);
  });

  it("leaves any other failure, and its overrides, to problemText", () => {
    const conflict = new ApiProblem({ code: "conflict", message: "taken" });
    expect(
      fieldProblemText(t, conflict, {
        fields,
        overrides: { conflict: "That name is taken." },
      }),
    ).toBe("That name is taken.");
    expect(fieldProblemText(t, new TypeError("Failed to fetch"), { fields })).toBe(
      problemText(t, new TypeError("Failed to fetch")),
    );
  });
});

describe("a file that cannot be read now (D241 §4, R70)", () => {
  const away = {
    reason: "nodeAway",
    nodeName: "devnas",
    unavailableAtMs: 1_790_000_000_000,
  } as const;
  const folder = { reason: "rootMissing", nodeName: "devnas", path: "/media/films" } as const;

  it("tells an admin what is missing, on which machine, and since when", () => {
    expect(unavailableText(t, away, true)).toMatch(
      /^This cannot be played now: the server cannot reach devnas, the computer the film is on, since .+\. Check that it is on and connected\.$/u,
    );
    expect(unavailableText(t, folder, true)).toBe(
      "This cannot be played now: the folder /media/films on devnas is missing.",
    );
  });

  it("tells a viewer only that it cannot be played now, or is still being read, naming no machine or folder", () => {
    expect(unavailableText(t, away, false)).toBe("This cannot be played now.");
    expect(unavailableText(t, folder, false)).toBe("This cannot be played now.");
    expect(unavailableText(t, { reason: "stillReading", nodeName: "devnas" }, false)).toBe(
      "This is still being read, and plays as soon as that is done.",
    );
  });

  it("is said of a play's refusal in the plain words, as its reader is not known there", () => {
    const refusal = new ApiProblem({
      code: "mediaUnreachable",
      message: "a note for developers",
      detail: folder,
    });
    expect(problemText(t, refusal)).toBe("This cannot be played now.");
  });
});

describe("a provider not answering (D231 §12)", () => {
  it("says since when, and when it will be checked again, when the server knows", () => {
    const knowing = new ApiProblem({
      code: "providerError",
      message: "a note for developers",
      detail: {
        reason: "unavailable",
        notAnsweringAtMs: 1_790_000_000_000,
        nextCheckAtMs: 1_790_000_480_000,
      },
    });
    const unknowing = new ApiProblem({
      code: "providerError",
      message: "a note for developers",
      detail: { reason: "unavailable" },
    });
    expect(providerProblemText(t, knowing, "identify.providerReason")).toMatch(
      /^TMDB has not been answering, since .+; it will be checked again at .+\.$/u,
    );
    expect(providerProblemText(t, unknowing, "identify.providerReason")).toBe(
      "TMDB is not answering right now. Try again later.",
    );
  });
});

describe("a playback the server no longer has", () => {
  it("says the server restarted and to press play, not that the film was removed", () => {
    const gone = new ApiProblem({ code: "playbackGone", message: "no such playback" });
    const text = problemText(t, gone);
    expect(text).toContain("The server restarted");
    expect(text).toContain("Reload the page to carry on");
    expect(text).not.toContain("removed");
  });
});

describe("a play of a file that cannot be converted (D344 §5)", () => {
  it("says the file cannot be converted for this device, never the server's message", () => {
    const refusal = new ApiProblem({ code: "cannotConvert", message: "a note for developers" });
    const text = problemText(t, refusal);
    expect(text).toContain("can't be converted for this device");
    expect(text).not.toContain("a note for developers");
  });
});

describe("a play on a server too slow to convert it (D457)", () => {
  it("says the server can't convert it fast enough to play here, never the server's message", () => {
    const refusal = new ApiProblem({ code: "tooSlowToConvert", message: "a note for developers" });
    const text = problemText(t, refusal);
    expect(text).toContain("can't convert this film fast enough to play it here");
    expect(text).not.toContain("a note for developers");
  });
});
