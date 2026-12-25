// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiProblem,
  clientProblemOf,
  failuresSentMost,
  failureText,
  reportFailure,
  sendFailuresTo,
  type FailureFacts,
} from "./problem.ts";

describe("reportFailure", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    // What a test reported before any sink is held for the next one's: sent nowhere, here.
    sendFailuresTo(() => undefined);
  });

  it("writes the failure's cause itself to the console, so what the words left out can be read", () => {
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cause = new SyntaxError("JSON.parse: unexpected end of data");
    reportFailure(cause);
    expect(written).toHaveBeenCalledOnce();
    expect(written.mock.calls[0]).toContain(cause);
  });

  it("sends each failure on to where the page sends them, its kind and its words, a few per page", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    reportFailure(new TypeError("Failed to fetch"));
    reportFailure(new ApiProblem({ code: "notFound", message: "no such film" }));
    expect(sent).toEqual(["TypeError: Failed to fetch", "notFound: no such film"]);
    for (let count = 0; count < failuresSentMost + 5; count += 1) {
      reportFailure(new Error("again"));
    }
    expect(sent).toHaveLength(failuresSentMost);
    expect(failureText("x".repeat(600))).toHaveLength(500);
  });

  // A sign-in's own connections are made before the page has anywhere to send failures, and one that
  // took half a minute said so nowhere (staging, 2026-10-23).
  it("holds what fails before the page sends failures anywhere, and sends it once it does", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.resetModules();
    const fresh = await import("./problem.ts");
    fresh.reportFailure(new Error("before the sign-in"));
    const sent: string[] = [];
    fresh.sendFailuresTo((text) => sent.push(text));
    fresh.reportFailure(new Error("after it"));
    expect(sent).toEqual(["Error: before the sign-in", "Error: after it"]);
  });

  // A player's fatal failure reached the log as the viewer's words alone, its code lost (D590 §2).
  it("sends a failure's facts on with its line, held alike until there is a sink", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.resetModules();
    const fresh = await import("./problem.ts");
    const facts = { code: "decode", whatFailed: "mediaError bufferAppendError", fileId: 17 };
    fresh.reportFailure(new Error("held"), "Orpheum: the player failed", facts);
    const sent: unknown[] = [];
    fresh.sendFailuresTo((text, _level, sentFacts) => sent.push([text, sentFacts]));
    fresh.reportFailure(new Error("sent"), "Orpheum: the player failed", facts);
    expect(sent).toEqual([
      ["Error: held", facts],
      ["Error: sent", facts],
    ]);
  });

  // VQ482: a cast's failure reached the log as its words alone, the events that led to it lost.
  it("sends the detail attached to a failure as what failed, where its report gives none", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.resetModules();
    const fresh = await import("./problem.ts");
    const sent: unknown[] = [];
    fresh.sendFailuresTo((_text, _level, facts) => sent.push(facts?.whatFailed));
    const cause = new Error("the device did not say it was ready in time");
    fresh.attachLogDetail(cause, "+0 request; +40 STARTED s1");
    fresh.reportFailure(cause);
    fresh.reportFailure(cause, "Orpheum:", { whatFailed: "the report's own" });
    fresh.reportFailure(new Error("no detail"));
    expect(sent).toEqual(["+0 request; +40 STARTED s1", "the report's own", undefined]);
  });

  it("makes the core's body of a line with its facts, each within the core's bound", () => {
    expect(clientProblemOf({ text: "Error: a request failed", level: "failure" }, "/")).toEqual({
      message: "Error: a request failed",
      page: "/",
    });
    expect(clientProblemOf({ text: "a note", level: "debug" }, "/")).toEqual({
      message: "a note",
      page: "/",
      level: "debug",
    });
    const facts = { code: "network", whatFailed: "w".repeat(600), fileId: 17 };
    expect(
      clientProblemOf(
        { text: "Error: the player failed", level: "failure", facts },
        `/${"p".repeat(300)}`,
      ),
    ).toEqual({
      message: "Error: the player failed",
      page: `/${"p".repeat(199)}`,
      code: "network",
      whatFailed: "w".repeat(500),
      fileId: 17,
    });
  });

  // A Fire TV's sign-in submitted on a checkbox's OK, and nothing said what the remote's keys had
  // done (the owner, 2026-10-30).
  it("sends a note for the log at the debug level, a failure as a failure, held alike until there is a sink", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "debug").mockImplementation(() => undefined);
    vi.resetModules();
    const fresh = await import("./problem.ts");
    fresh.noteForTheLog("a form's OK, held");
    const sent: [string, string][] = [];
    fresh.sendFailuresTo((text, level) => sent.push([text, level]));
    fresh.noteForTheLog("x".repeat(600));
    fresh.reportFailure(new Error("a failure"));
    expect(sent).toEqual([
      ["a form's OK, held", "debug"],
      ["x".repeat(500), "debug"],
      ["Error: a failure", "failure"],
    ]);
  });

  // A cast receiver's notes of what its remote did were logged at the debug level, which the core's
  // log keeps half an hour, so a tester's report days after found none (the owner, 2026-12-25; D851 §4).
  it("sends a note at the info level where told, with its level in the core's body", async () => {
    vi.spyOn(console, "debug").mockImplementation(() => undefined);
    vi.resetModules();
    const fresh = await import("./problem.ts");
    const sent: [string, string][] = [];
    fresh.sendFailuresTo((text, level) => sent.push([text, level]));
    fresh.noteForTheLog("CAF's Stop", "info");
    expect(sent).toEqual([["CAF's Stop", "info"]]);
    expect(clientProblemOf({ text: "CAF's Stop", level: "info" }, "/")).toEqual({
      message: "CAF's Stop",
      page: "/",
      level: "info",
    });
  });

  // A page's report of a refusal held nothing that joined it to the core's lines for the request it
  // was (the logging audit, 2026-12-01).
  it("keeps a refused request's ID and code from its answer, and sends them with the failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.resetModules();
    const fresh = await import("./problem.ts");
    const response = new Response(null, {
      status: 404,
      headers: { "X-Request-ID": "ABCDEFGHIJ234567" },
    });
    const refused = { error: { error: { code: "notFound", message: "no such film" } }, response };
    let caught: unknown;
    try {
      fresh.dataOrThrow(refused as Parameters<typeof fresh.dataOrThrow>[0]);
    } catch (cause) {
      caught = cause;
    }
    expect(caught).toBeInstanceOf(fresh.ApiProblem);
    expect(caught instanceof fresh.ApiProblem ? caught.requestId : undefined).toBe(
      "ABCDEFGHIJ234567",
    );
    const answered = new Response(JSON.stringify({ error: { code: "conflict", message: "x" } }), {
      status: 409,
      headers: { "X-Request-ID": "KLMNOPQRST234567" },
    });
    expect((await fresh.problemFromAnswer(answered)).requestId).toBe("KLMNOPQRST234567");
    const unnamed = new Response("{}", {
      status: 502,
      headers: { "X-Request-ID": "not one-word" },
    });
    expect((await fresh.problemFromAnswer(unnamed)).requestId).toBeUndefined();
    const sent: (FailureFacts | undefined)[] = [];
    fresh.sendFailuresTo((_text, _level, facts) => sent.push(facts));
    fresh.reportFailure(caught);
    expect(sent[0]).toMatchObject({ problemCode: "notFound", requestId: "ABCDEFGHIJ234567" });
  });

  it("sends what joins a line to the core's lines in the core's body, a code of another form left out", () => {
    const facts = {
      problemCode: "notFound",
      requestId: "ABCDEFGHIJ234567",
      playbackId: 41,
      droppedBefore: 3,
    };
    expect(clientProblemOf({ text: "a failure", level: "failure", facts }, "/")).toEqual({
      message: "a failure",
      page: "/",
      ...facts,
    });
    const otherForm = { problemCode: "not a word", droppedBefore: 2_000_000 };
    expect(clientProblemOf({ text: "a failure", level: "failure", facts: otherForm }, "/")).toEqual(
      { message: "a failure", page: "/", droppedBefore: 1_000_000 },
    );
  });

  // A failure that is one client's was told from another's by nothing (the logging drill, 2026-12-01).
  it("sends a failure with the client it came from, a build or script of another form left out, a note without", () => {
    const client = { pageBuild: "v0.8.18", clientScript: "index-B4x_9kQ2.js" };
    expect(clientProblemOf({ text: "a failure", level: "failure" }, "/", client)).toEqual({
      message: "a failure",
      page: "/",
      ...client,
    });
    const otherForm = { pageBuild: "v0.8 18", clientScript: "/assets/index-x.js" };
    expect(clientProblemOf({ text: "a failure", level: "failure" }, "/", otherForm)).toEqual({
      message: "a failure",
      page: "/",
    });
    expect(clientProblemOf({ text: "a note", level: "debug" }, "/", client)).toEqual({
      message: "a note",
      page: "/",
      level: "debug",
    });
  });

  // A page that froze often spent the bound its failures share before the player's fatal failure came,
  // and what it dropped said nothing of itself (the logging audit, 2026-12-01).
  it("sends each bound's lines within its own, a fatal failure past the others', and counts what it drops on the next", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.resetModules();
    const fresh = await import("./problem.ts");
    const sent: [string, number | undefined][] = [];
    fresh.sendFailuresTo((text, _level, facts) => sent.push([text, facts?.droppedBefore]));
    const freezesPast = fresh.reportsSentMost.freezes + 4;
    for (let count = 0; count < freezesPast; count += 1) {
      fresh.reportFailure("the page froze", "Orpheum:", { bound: "freezes" });
    }
    for (let count = 0; count < fresh.reportsSentMost.failures; count += 1) {
      fresh.reportFailure(new Error("a failure"));
    }
    fresh.reportFailure(new Error("one more"));
    fresh.reportFailure(new Error("the player failed"), "Orpheum:", {
      code: "decode",
      bound: "fatal",
    });
    const freezes = sent.filter(([text]) => text === "the page froze");
    expect(freezes).toHaveLength(fresh.reportsSentMost.freezes);
    expect(sent.filter(([text]) => text === "Error: one more")).toEqual([]);
    expect(sent.find(([text]) => text === "Error: a failure")).toEqual(["Error: a failure", 4]);
    expect(sent.at(-1)).toEqual(["Error: the player failed", 1]);
  });
});
