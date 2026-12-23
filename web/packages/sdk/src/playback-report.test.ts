// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { createApi } from "./client.ts";
import { ReportRefused, mayPass, reportSeqCounter, sendReport } from "./playback-report.ts";
import { ApiProblem } from "./problem.ts";
import { RtcUnconnected } from "./rtc-connect.ts";
import { ChannelClosedError } from "./rtc-request.ts";

/** A core answering every report with answer. */
function coreAnswering(answer: () => Response): ReturnType<typeof createApi> {
  return createApi({
    origin: "https://core.example",
    getToken: () => "the-session",
    fetch: () => Promise.resolve(answer()),
  });
}

/** A refusal in the core's shape. */
function refusal(status: number, error: Record<string, unknown>): () => Response {
  return () => Response.json({ error: { message: "a note for developers", ...error } }, { status });
}

const report = {
  reportSeq: 1,
  sentMonoMs: 0,
  positionMs: 0,
  positionReadMonoMs: 0,
  events: [],
  spans: [],
};

/** How sending one report ends when the core answers it so: "sent", or the failure. */
async function sendingEndsWith(answer: () => Response): Promise<unknown> {
  return await sendReport(coreAnswering(answer), { mediaToken: "m" }, report).then(
    () => "sent",
    (cause: unknown) => cause,
  );
}

describe("one sender of play reports, and one rule for a report refused for good", () => {
  it("refuses for good what waiting cannot change, by the core's code, and passes the rest", async () => {
    const gone = await sendingEndsWith(refusal(404, { code: "playbackGone" }));
    expect(gone instanceof ReportRefused && gone.cause instanceof ApiProblem).toBe(true);
    const foreign = await sendingEndsWith(() => new Response("<html>", { status: 500 }));
    expect(foreign).toBeInstanceOf(ReportRefused);
    const away = refusal(503, {
      code: "mediaUnreachable",
      detail: { reason: "nodeAway", nodeName: "nas" },
    });
    const awayEnded = await sendingEndsWith(away);
    expect(awayEnded instanceof ApiProblem && mayPass(awayEnded)).toBe(true);
    const busy = await sendingEndsWith(refusal(503, { code: "migrating" }));
    expect(busy instanceof ApiProblem && mayPass(busy)).toBe(true);
    expect(mayPass(new TypeError("Failed to fetch"))).toBe(true);
    // Every way the one verdict reads as the path's loss passes, not fetch's alone (D805).
    expect(mayPass(new ChannelClosedError("/api/v1/playback/report", "closed"))).toBe(true);
    expect(mayPass(new RtcUnconnected({ ice: "failed", connection: "failed" }, "failed"))).toBe(
      true,
    );
    expect(mayPass(new Error("something else"))).toBe(false);
  });

  it("answers a lower quality, and no stop, which an older core may still send (D643)", async () => {
    const lower = { lowerQuality: { height: 480 } };
    const api = coreAnswering(() => Response.json(lower));
    expect(await sendReport(api, { mediaToken: "m" }, report)).toEqual(lower);
    const older = coreAnswering(() => Response.json({ stop: { message: "Back soon" } }));
    expect(await sendReport(older, { mediaToken: "m" }, report)).toEqual({});
    const quiet = coreAnswering(() => Response.json({ lowerQuality: null }));
    expect(await sendReport(quiet, { mediaToken: "m" }, report)).toEqual({});
  });

  it("numbers one playback's reports on from its last, across its counters", () => {
    const first = reportSeqCounter("numbered");
    expect([first(), first()]).toEqual([1, 2]);
    expect(reportSeqCounter("numbered")()).toBe(3);
    expect(reportSeqCounter("another")()).toBe(1);
  });
});
